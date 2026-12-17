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
const quotedDatabaseName = `"${databaseName}"`;
let created = false;
let currentStep = "leer la configuración local";
let adminUrl;
let testUrl;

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
    const { rows } = await migrationClient.query(
      "SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', $1::text, $2::text) AS command",
      ["buqfit_runtime", env.BUQFIT_RUNTIME_PASSWORD],
    );
    await migrationClient.query(rows[0].command);
    currentStep = "aplicar las semillas versionadas";
    await migrationClient.query(await readFile("db/seed.sql", "utf8"));
    await migrationClient.query(
      `GRANT CONNECT ON DATABASE ${quotedDatabaseName} TO buqfit_runtime`,
    );
  } finally {
    await migrationClient.end();
  }

  const testRuntime = new URL(runtime.toString());
  testRuntime.pathname = `/${databaseName}`;
  testUrl = testRuntime.toString();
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
}
