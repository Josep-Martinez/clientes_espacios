import { spawn, spawnSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, chmod, open, readFile, rm, stat } from "node:fs/promises";
import { once } from "node:events";
import { resolve } from "node:path";
import pg from "pg";
import { applyMigrations } from "./lib/databaseMigrations.mjs";
import {
  ensureLocalDatabaseEnv,
  readLocalDatabaseEnv,
} from "./lib/localDatabase.mjs";
import { withDatabaseLifecycleLock } from "./lib/databaseLocks.mjs";

const { Client } = pg;
const isWindows = process.platform === "win32";
const action = process.argv[2] ?? "start";
const envPath = resolve(process.cwd(), ".env.docker.local");

function isDockerReady() {
  const result = spawnSync("docker", ["info"], {
    stdio: "ignore",
    shell: isWindows,
  });
  return !result.error && result.status === 0;
}

function ensureDockerReady() {
  if (isDockerReady()) return;
  throw new Error(
    "Docker no está listo. Abre Docker Desktop, espera a que el motor indique que está en marcha y vuelve a ejecutar el comando.",
  );
}

function runCompose(args, { quiet = false } = {}) {
  const result = spawnSync(
    "docker",
    ["compose", "--env-file", envPath, "-f", "compose.yaml", ...args],
    {
      cwd: process.cwd(),
      stdio: quiet ? "ignore" : "inherit",
      shell: isWindows,
    },
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      "No se pudo completar el comando de Docker Compose. Comprueba Docker Desktop con `docker info`.",
    );
  }
}

async function withClient(connectionString, callback) {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  try {
    return await callback(client);
  } finally {
    await client.end();
  }
}

async function configureRuntimeRole(client, password) {
  const { rows } = await client.query(
    "SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', $1::text, $2::text) AS command",
    ["buqfit_runtime", password],
  );
  await client.query(rows[0].command);
}

async function seedEmptyDatabase(client) {
  await withDatabaseLifecycleLock(client, async () => {
    await client.query(`CREATE TABLE IF NOT EXISTS public.buqfit_seed_runs (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const marker = await client.query(
      "SELECT 1 FROM public.buqfit_seed_runs WHERE name='development'",
    );
    if (marker.rowCount) return;
    const existing = await client.query(
      "SELECT to_regclass('buqfit.actors') IS NOT NULL AND EXISTS (SELECT 1 FROM buqfit.actors) AS has_data",
    );
    if (existing.rows[0]?.has_data) {
      process.stdout.write(
        "La base ya contiene actores; no se cargan semillas para proteger los datos existentes.\n",
      );
      return;
    }

    await client.query("BEGIN");
    try {
      await client.query(await readFile("db/seed.sql", "utf8"));
      await client.query(
        "INSERT INTO public.buqfit_seed_runs(name) VALUES('development') ON CONFLICT DO NOTHING",
      );
      await client.query("COMMIT");
      process.stdout.write("Datos ficticios de desarrollo cargados.\n");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  });
}

async function startDatabase() {
  ensureDockerReady();
  await ensureLocalDatabaseEnv();
  const env = await readLocalDatabaseEnv();
  runCompose(["up", "-d", "--wait"]);
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await applyMigrations(client);
    await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
    await seedEmptyDatabase(client);
  });
  process.stdout.write(
    "PostgreSQL está listo en Docker; sus datos permanecen en el volumen buqfit_postgres_data.\n",
  );
}

async function migrateDatabase() {
  const env = await readLocalDatabaseEnv();
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await applyMigrations(client);
    await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
  });
}

async function seedDatabase() {
  const env = await readLocalDatabaseEnv();
  await withClient(env.DATABASE_ADMIN_URL, seedEmptyDatabase);
}

async function backupDatabase() {
  await readLocalDatabaseEnv();
  const backupDirectory = resolve(process.cwd(), "backups");
  await mkdir(backupDirectory, { recursive: true, mode: 0o700 });
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const path = resolve(backupDirectory, `buqfit-${timestamp}.dump`);
  const output = await open(path, "wx", 0o600);
  try {
    const child = spawn(
      "docker",
      [
        "compose",
        "--env-file",
        envPath,
        "-f",
        "compose.yaml",
        "exec",
        "-T",
        "postgres",
        "pg_dump",
        "-U",
        "postgres",
        "-d",
        "buqfit",
        "--format=custom",
      ],
      {
        cwd: process.cwd(),
        stdio: ["ignore", output.fd, "ignore"],
        shell: isWindows,
      },
    );
    const [code] = await once(child, "close");
    if (code !== 0) throw new Error("pg_dump terminó con error.");
    await output.sync();
  } catch {
    await output.close();
    await rm(path, { force: true });
    throw new Error(
      "No se pudo crear la copia local. Comprueba Docker y el espacio disponible.",
    );
  }
  await output.close();
  await chmod(path, 0o600);
  process.stdout.write(`Copia de PostgreSQL creada en ${path}.\n`);
}

async function runRestore(args, archivePath, { captureStdout = false } = {}) {
  await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(
      "docker",
      [
        "compose",
        "--env-file",
        envPath,
        "-f",
        "compose.yaml",
        "exec",
        "-T",
        "postgres",
        ...args,
      ],
      {
        cwd: process.cwd(),
        stdio: ["pipe", captureStdout ? "pipe" : "ignore", "pipe"],
        shell: isWindows,
      },
    );
    let stderr = "";
    let stdout = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    if (captureStdout) {
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
    }
    child.on("error", rejectPromise);
    child.stdin.on("error", (error) => {
      if (error?.code === "EPIPE") return;
      child.kill();
      rejectPromise(
        new Error("No se pudo enviar la copia al restaurador PostgreSQL."),
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolvePromise(stdout);
      else {
        const categories = [
          ["permisos", /permission denied|must be superuser/i],
          ["duplicados", /duplicate key/i],
          ["clave foránea", /foreign key|violates foreign key constraint/i],
          ["objeto de esquema ausente", /does not exist/i],
          [
            "versión o formato de archivo",
            /unsupported version|not a valid archive/i,
          ],
        ];
        const category =
          categories.find(([, pattern]) => pattern.test(stderr))?.[0] ??
          "error de restauración PostgreSQL";
        rejectPromise(
          new Error(
            `La copia no se pudo validar/restaurar (${category}). No se muestran datos del respaldo.`,
          ),
        );
      }
    });
    createReadStream(archivePath)
      .on("error", () => {
        child.kill();
        rejectPromise(new Error("No se pudo leer la copia desde el disco."));
      })
      .pipe(child.stdin);
  });
}

function readArchiveTableDataEntries(restoreList) {
  return new Set(
    restoreList
      .split(/\r?\n/)
      .map((line) =>
        line.match(/^\d+;\s+\d+\s+\d+\s+TABLE DATA\s+buqfit\s+(\S+)/),
      )
      .filter(Boolean)
      .map(([, tableName]) => tableName),
  );
}

async function importLegacyDatabase(archiveArgument) {
  if (!archiveArgument) {
    throw new Error("Indica la ruta de la copia .dump que quieres importar.");
  }
  const archivePath = resolve(process.cwd(), archiveArgument);
  const archiveStat = await stat(archivePath).catch(() => null);
  if (!archiveStat?.isFile() || archiveStat.size === 0) {
    throw new Error("No se encontró una copia PostgreSQL válida en esa ruta.");
  }
  await ensureLocalDatabaseEnv();
  runCompose(["up", "-d", "--wait"]);
  const restoreList = await runRestore(["pg_restore", "--list"], archivePath, {
    captureStdout: true,
  });
  const archiveTables = readArchiveTableDataEntries(restoreList);
  const env = await readLocalDatabaseEnv();
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await withDatabaseLifecycleLock(client, async () => {
      await applyMigrations(client);
      const { rows } = await client.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='buqfit' ORDER BY tablename",
      );
      const restoreTables = rows.map(({ tablename }) => tablename);
      // This catalog is migration-owned. Keep its canonical values from the new schema.
      const dataTables = restoreTables.filter(
        (tablename) => tablename !== "professional_qualification_rules",
      );
      const missingTables = restoreTables.filter(
        (tablename) => !archiveTables.has(tablename),
      );
      const unexpectedTables = [...archiveTables].filter(
        (tablename) => !restoreTables.includes(tablename),
      );
      if (missingTables.length > 0 || unexpectedTables.length > 0) {
        throw new Error(
          "La copia y el esquema de destino no contienen las mismas tablas de BuqFit. No se inicia la importación; revisa la copia antes de continuar.",
        );
      }

      const qualificationRules = await client.query(
        "SELECT count(*)::integer AS count FROM buqfit.professional_qualification_rules",
      );
      if (qualificationRules.rows[0].count === 0) {
        throw new Error(
          "El catálogo de requisitos del esquema nuevo está vacío. Se cancela la importación para proteger las referencias de BuqFit.",
        );
      }

      await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
      await client.query("ALTER ROLE buqfit_runtime NOLOGIN");
      try {
        const sessions = await client.query(
          `SELECT count(*)::integer AS count
             FROM pg_stat_activity
            WHERE datname=current_database()
              AND pid<>pg_backend_pid()
              AND backend_type='client backend'`,
        );
        if (sessions.rows[0].count > 0) {
          throw new Error(
            "Hay otra conexión abierta a la base. Detén la API y cierra las herramientas de PostgreSQL antes de importar.",
          );
        }

        const tablesWithData = [];
        for (const tablename of restoreTables) {
          if (tablename === "professional_qualification_rules") continue;
          const safeName = tablename.replaceAll('"', '""');
          const result = await client.query(
            `SELECT EXISTS (SELECT 1 FROM buqfit."${safeName}" LIMIT 1) AS has_data`,
          );
          if (result.rows[0].has_data) tablesWithData.push(tablename);
        }
        if (tablesWithData.length > 0) {
          throw new Error(
            "La base de destino ya contiene datos de BuqFit; se cancela la importación para evitar mezclarlos o sobrescribirlos.",
          );
        }

        await runRestore(
          [
            "pg_restore",
            "--data-only",
            "--schema=buqfit",
            "--no-owner",
            "--no-acl",
            "--single-transaction",
            "--exit-on-error",
            ...dataTables.flatMap((tablename) => ["--table", tablename]),
            "-U",
            "postgres",
            "-d",
            "buqfit",
          ],
          archivePath,
        );

        const invalidConstraints = await client.query(
          `SELECT count(*)::integer AS count
             FROM pg_constraint
            WHERE contype='f' AND connamespace='buqfit'::regnamespace
              AND NOT convalidated`,
        );
        if (invalidConstraints.rows[0].count > 0) {
          throw new Error(
            "La importación dejó relaciones de clave foránea sin validar.",
          );
        }

        await client.query(`CREATE TABLE IF NOT EXISTS public.buqfit_seed_runs (
          name text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        )`);
        await client.query(
          "INSERT INTO public.buqfit_seed_runs(name) VALUES('development') ON CONFLICT DO NOTHING",
        );
        const counts = await client.query(`
          SELECT
            (SELECT count(*) FROM buqfit.actors)::integer AS actors,
            (SELECT count(*) FROM buqfit.orders)::integer AS orders,
            (SELECT count(*) FROM buqfit.booking_occurrences)::integer AS bookings,
            (SELECT count(*) FROM buqfit.professional_private_documents)::integer AS private_documents
        `);
        process.stdout.write(
          `Importación validada en ${dataTables.length} tablas de BuqFit. Datos restaurados: ${counts.rows[0].actors} actores, ${counts.rows[0].orders} pedidos, ${counts.rows[0].bookings} reservas y ${counts.rows[0].private_documents} documentos privados.\n`,
        );
      } finally {
        await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
      }
    });
  });
}

try {
  if (action === "start") await startDatabase();
  else if (action === "stop") {
    await readLocalDatabaseEnv();
    runCompose(["stop"]);
    process.stdout.write(
      "PostgreSQL detenido; el volumen y los datos se conservan.\n",
    );
  } else if (action === "migrate") await migrateDatabase();
  else if (action === "seed") await seedDatabase();
  else if (action === "status") {
    await readLocalDatabaseEnv();
    runCompose(["ps"]);
  } else if (action === "backup") await backupDatabase();
  else if (action === "import-legacy")
    await importLegacyDatabase(process.argv[3]);
  else
    throw new Error(
      "Comando desconocido. Usa start, stop, migrate, seed, status, backup o import-legacy.",
    );
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Error inesperado en PostgreSQL local."}\n`,
  );
  process.exitCode = 1;
}
