import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import pg from "pg";
import {
  readLocalDatabaseEnv,
  requireLoopbackUrl,
} from "./lib/localDatabase.mjs";
import { applyMigrations } from "./lib/databaseMigrations.mjs";
import { assertComposeDatabaseMatches } from "./lib/localComposeDatabase.mjs";

const { Client } = pg;
const databaseName = `buqfit_test_${process.pid}_${randomBytes(4).toString("hex")}`;
const testRoleName = `buqfit_test_${process.pid}_${randomBytes(4).toString("hex")}`;
const testRolePassword = randomBytes(32).toString("hex");
const quotedDatabaseName = `"${databaseName}"`;
let created = false;
let testRoleCreated = false;
let currentStep = "leer la configuración local";
let adminUrl;
let testUrl;

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function grantRuntimePrivileges(client) {
  const { rows: schemaRows } = await client.query(
    `SELECT has_schema_privilege('buqfit_runtime','buqfit','USAGE') AS can_use,
            has_schema_privilege('buqfit_runtime','buqfit','CREATE') AS can_create`,
  );
  if (schemaRows[0]?.can_use) {
    await client.query(
      `GRANT USAGE ON SCHEMA buqfit TO ${quoteIdentifier(testRoleName)}`,
    );
  }
  if (schemaRows[0]?.can_create) {
    await client.query(
      `GRANT CREATE ON SCHEMA buqfit TO ${quoteIdentifier(testRoleName)}`,
    );
  }

  const { rows: relations } = await client.query(`
    SELECT c.oid, c.relname,
           has_table_privilege('buqfit_runtime',c.oid,'SELECT') AS can_select,
           has_table_privilege('buqfit_runtime',c.oid,'INSERT') AS can_insert,
           has_table_privilege('buqfit_runtime',c.oid,'UPDATE') AS can_update,
           has_table_privilege('buqfit_runtime',c.oid,'DELETE') AS can_delete,
           has_table_privilege('buqfit_runtime',c.oid,'TRUNCATE') AS can_truncate,
           has_table_privilege('buqfit_runtime',c.oid,'REFERENCES') AS can_reference,
           has_table_privilege('buqfit_runtime',c.oid,'TRIGGER') AS can_trigger
      FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid=c.relnamespace
     WHERE n.nspname='buqfit' AND c.relkind IN ('r','p','v','m','f')
  `);
  const tablePrivileges = [
    ["SELECT", "can_select"],
    ["INSERT", "can_insert"],
    ["UPDATE", "can_update"],
    ["DELETE", "can_delete"],
    ["TRUNCATE", "can_truncate"],
    ["REFERENCES", "can_reference"],
    ["TRIGGER", "can_trigger"],
  ];
  const columnPrivileges = [
    ["SELECT", "can_select", "can_select"],
    ["INSERT", "can_insert", "can_insert"],
    ["UPDATE", "can_update", "can_update"],
    ["REFERENCES", "can_reference", "can_reference"],
  ];
  for (const relation of relations) {
    const qualifiedName = `buqfit.${quoteIdentifier(relation.relname)}`;
    const grants = tablePrivileges
      .filter(([, property]) => relation[property])
      .map(([privilege]) => privilege);
    if (grants.length > 0) {
      await client.query(
        `GRANT ${grants.join(", ")} ON TABLE ${qualifiedName} TO ${quoteIdentifier(testRoleName)}`,
      );
    }

    const { rows: columns } = await client.query(
      `SELECT a.attname,
              has_column_privilege('buqfit_runtime',c.oid,a.attnum,'SELECT') AS can_select,
              has_column_privilege('buqfit_runtime',c.oid,a.attnum,'INSERT') AS can_insert,
              has_column_privilege('buqfit_runtime',c.oid,a.attnum,'UPDATE') AS can_update,
              has_column_privilege('buqfit_runtime',c.oid,a.attnum,'REFERENCES') AS can_reference
         FROM pg_attribute AS a
         JOIN pg_class AS c ON c.oid=a.attrelid
        WHERE c.oid=$1 AND a.attnum>0 AND NOT a.attisdropped`,
      [relation.oid],
    );
    for (const [privilege, property, tableProperty] of columnPrivileges) {
      if (relation[tableProperty]) continue;
      const grantedColumns = columns
        .filter((column) => column[property])
        .map((column) => quoteIdentifier(column.attname));
      if (grantedColumns.length > 0) {
        await client.query(
          `GRANT ${privilege} (${grantedColumns.join(", ")}) ON TABLE ${qualifiedName} TO ${quoteIdentifier(testRoleName)}`,
        );
      }
    }
  }

  const { rows: sequences } = await client.query(`
    SELECT c.relname,
           has_sequence_privilege('buqfit_runtime',c.oid,'USAGE') AS can_use,
           has_sequence_privilege('buqfit_runtime',c.oid,'SELECT') AS can_select,
           has_sequence_privilege('buqfit_runtime',c.oid,'UPDATE') AS can_update
      FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid=c.relnamespace
     WHERE n.nspname='buqfit' AND c.relkind='S'
  `);
  for (const sequence of sequences) {
    const grants = [
      ["USAGE", sequence.can_use],
      ["SELECT", sequence.can_select],
      ["UPDATE", sequence.can_update],
    ]
      .filter(([, granted]) => granted)
      .map(([privilege]) => privilege);
    if (grants.length > 0) {
      await client.query(
        `GRANT ${grants.join(", ")} ON SEQUENCE buqfit.${quoteIdentifier(sequence.relname)} TO ${quoteIdentifier(testRoleName)}`,
      );
    }
  }

  const { rows: functions } = await client.query(`
    SELECT p.oid
      FROM pg_proc AS p
      JOIN pg_namespace AS n ON n.oid=p.pronamespace
     WHERE n.nspname='buqfit'
       AND has_function_privilege('buqfit_runtime',p.oid,'EXECUTE')
  `);
  for (const { oid } of functions) {
    const { rows } = await client.query(
      "SELECT format('GRANT EXECUTE ON FUNCTION %s TO %I', $1::regprocedure, $2::text) AS command",
      [oid, testRoleName],
    );
    await client.query(rows[0].command);
  }
}

async function applySchema() {
  const env = await readLocalDatabaseEnv();
  const admin = requireLoopbackUrl(
    env.DATABASE_ADMIN_URL,
    "La conexión administrativa",
  );
  if (
    !["postgres:", "postgresql:"].includes(admin.protocol) ||
    admin.pathname.replace(/^\//, "") !== "buqfit" ||
    decodeURIComponent(admin.username) !== "postgres"
  ) {
    throw new Error(
      "La conexión administrativa no apunta a la base local esperada.",
    );
  }
  adminUrl = admin.toString();

  const runtime = requireLoopbackUrl(env.DATABASE_URL, "DATABASE_URL");
  if (
    !["postgres:", "postgresql:"].includes(runtime.protocol) ||
    runtime.hostname !== admin.hostname ||
    runtime.port !== admin.port ||
    decodeURIComponent(runtime.username) !== "buqfit_runtime" ||
    runtime.pathname.replace(/^\//, "") !== "buqfit"
  ) {
    throw new Error(
      "DATABASE_URL debe usar el rol buqfit_runtime de PostgreSQL local.",
    );
  }

  currentStep = "crear la base de integración desechable";
  const adminClient = new Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: 5_000,
  });
  await adminClient.connect();
  try {
    await assertComposeDatabaseMatches(adminClient);
    await adminClient.query(
      `CREATE DATABASE ${quotedDatabaseName} TEMPLATE template0`,
    );
    created = true;
  } finally {
    await adminClient.end();
  }

  const targetAdmin = new URL(adminUrl);
  targetAdmin.pathname = `/${databaseName}`;
  const migrationClient = new Client({
    connectionString: targetAdmin.toString(),
    connectionTimeoutMillis: 5_000,
  });
  await migrationClient.connect();
  try {
    currentStep = "aplicar las migraciones versionadas";
    await applyMigrations(migrationClient);
    currentStep = "aplicar las semillas versionadas";
    await migrationClient.query(await readFile("db/seed.sql", "utf8"));
    const createRole = await migrationClient.query(
      "SELECT format('CREATE ROLE %I WITH LOGIN INHERIT PASSWORD %L', $1::text, $2::text) AS command",
      [testRoleName, testRolePassword],
    );
    await migrationClient.query(createRole.rows[0].command);
    testRoleCreated = true;
    await migrationClient.query(
      `GRANT CONNECT ON DATABASE ${quotedDatabaseName} TO "${testRoleName}"`,
    );
    currentStep = "copiar los permisos mínimos al rol temporal";
    await grantRuntimePrivileges(migrationClient);
  } finally {
    await migrationClient.end();
  }

  const testRuntime = new URL(runtime.toString());
  testRuntime.pathname = `/${databaseName}`;
  testRuntime.username = testRoleName;
  testRuntime.password = testRolePassword;
  testUrl = testRuntime.toString();
}

async function dropTestRole() {
  if (!testRoleCreated || !adminUrl) return;
  const client = new Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  try {
    const { rows } = await client.query(
      "SELECT format('DROP ROLE %I', $1::text) AS command",
      [testRoleName],
    );
    await client.query(rows[0].command);
    testRoleCreated = false;
  } finally {
    await client.end();
  }
}

async function dropDatabase() {
  if (!created || !adminUrl) return;
  const client = new Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  try {
    await client.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()",
      [databaseName],
    );
    await client.query(`DROP DATABASE ${quotedDatabaseName}`);
    created = false;
  } finally {
    await client.end();
  }
}

try {
  await applySchema();
  process.stdout.write(
    "Pruebas de integración sobre una base local desechable.\n",
  );
  const result = spawnSync(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--experimental-strip-types",
      "--test",
      "tests/integration/buqfit-api.test.mjs",
    ],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        BUQFIT_TEST_DATABASE_URL: testUrl,
      },
      stdio: "inherit",
    },
  );
  if (result.error)
    throw new Error("No se pudieron iniciar las pruebas de integración.");
  if (result.status !== 0) process.exitCode = result.status ?? 1;
} catch (error) {
  const detail = error instanceof Error ? error.message : "error desconocido";
  process.stderr.write(
    `Pruebas de integración bloqueadas al ${currentStep}: ${detail}\n`,
  );
  process.exitCode = 1;
} finally {
  try {
    await dropDatabase();
  } catch {
    process.stderr.write(
      `No se pudo eliminar la base temporal ${databaseName}; bórrala solo después de comprobar que no contiene datos necesarios.\n`,
    );
    process.exitCode = 1;
  }
  try {
    await dropTestRole();
  } catch {
    process.stderr.write(
      `No se pudo eliminar el rol temporal ${testRoleName}; bórralo solo después de comprobar que ya no se usa.\n`,
    );
    process.exitCode = 1;
  }
}
