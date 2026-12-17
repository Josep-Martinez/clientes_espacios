import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import pg from "pg";
import { applyMigrations } from "./lib/databaseMigrations.mjs";
import {
  ensureLocalDatabaseEnv,
  readLocalDatabaseEnv,
} from "./lib/localDatabase.mjs";
import { withDatabaseLifecycleLock } from "./lib/databaseLocks.mjs";
import {
  ProcessCancelledError,
  waitForChildClose,
} from "./lib/processCancellation.mjs";
import {
  assertComposeDatabaseMatches,
  composeEnvironment,
} from "./lib/localComposeDatabase.mjs";
import { missingArchiveTables, rowCountsMatch } from "./lib/legacyImport.mjs";
import { finalizeLegacyImport } from "./lib/legacyImportFinalization.mjs";
import { recoverEmptyFailedLegacyImport } from "./lib/legacyImportRecovery.mjs";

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
      env: composeEnvironment(),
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

async function configureRuntimeRole(client, password, { login = true } = {}) {
  const { rows } = await client.query(
    "SELECT format('ALTER ROLE %I WITH %s PASSWORD %L', $1::text, $2::text, $3::text) AS command",
    ["buqfit_runtime", login ? "LOGIN" : "NOLOGIN", password],
  );
  await client.query(rows[0].command);
}

async function assertNoPendingLegacyImport(client) {
  const importTable = await client.query(
    "SELECT to_regclass('public.buqfit_legacy_imports') AS name",
  );
  if (!importTable.rows[0]?.name) return;
  const pendingImport = await client.query(
    "SELECT EXISTS (SELECT 1 FROM public.buqfit_legacy_imports WHERE status='pending') AS pending",
  );
  if (pendingImport.rows[0]?.pending) {
    throw new Error(
      "Hay una importación histórica pendiente. Repite `pnpm db:import-legacy` con el mismo respaldo antes de iniciar la aplicación.",
    );
  }
}

async function grantLegacyImportReceiptVisibility(client) {
  const importTable = await client.query(
    "SELECT to_regclass('public.buqfit_legacy_imports') AS name",
  );
  if (!importTable.rows[0]?.name) return;
  await client.query(
    "GRANT SELECT (status) ON public.buqfit_legacy_imports TO buqfit_runtime",
  );
}

async function prepareLegacyImportMigration(client, archiveSha256) {
  const importTable = await client.query(
    "SELECT to_regclass('public.buqfit_legacy_imports') AS name",
  );
  if (!importTable.rows[0]?.name) return false;
  const pendingReceipts = await client.query(
    `SELECT
       EXISTS (SELECT 1 FROM public.buqfit_legacy_imports
                WHERE status='pending' AND archive_sha256=$1) AS current_pending,
       EXISTS (SELECT 1 FROM public.buqfit_legacy_imports
                WHERE status='pending' AND archive_sha256<>$1) AS another_pending`,
    [archiveSha256],
  );
  if (
    !pendingReceipts.rows[0]?.current_pending &&
    !pendingReceipts.rows[0]?.another_pending
  ) {
    return false;
  }

  await client.query("ALTER ROLE buqfit_runtime NOLOGIN");
  if (pendingReceipts.rows[0]?.another_pending) {
    throw new Error(
      "Hay otra importación histórica pendiente con un respaldo distinto. Repite primero esa importación con su archivo original.",
    );
  }
  return true;
}

async function seedEmptyDatabase(client) {
  await withDatabaseLifecycleLock(client, async () => {
    await client.query(`CREATE TABLE IF NOT EXISTS public.buqfit_seed_runs (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    await assertNoPendingLegacyImport(client);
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
    await withDatabaseLifecycleLock(client, async () => {
      await assertComposeDatabaseMatches(client);
      await assertNoPendingLegacyImport(client);
      await applyMigrations(client);
      await assertNoPendingLegacyImport(client);
      await grantLegacyImportReceiptVisibility(client);
      await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
      await seedEmptyDatabase(client);
    });
  });
  process.stdout.write(
    "PostgreSQL está listo en Docker; sus datos permanecen en el volumen buqfit_postgres_data.\n",
  );
}

async function migrateDatabase() {
  ensureDockerReady();
  await ensureLocalDatabaseEnv();
  const env = await readLocalDatabaseEnv();
  runCompose(["up", "-d", "--wait"]);
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await withDatabaseLifecycleLock(client, async () => {
      await assertComposeDatabaseMatches(client);
      await assertNoPendingLegacyImport(client);
      await applyMigrations(client);
      await assertNoPendingLegacyImport(client);
      await grantLegacyImportReceiptVisibility(client);
      await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
    });
  });
}

async function seedDatabase() {
  ensureDockerReady();
  await ensureLocalDatabaseEnv();
  const env = await readLocalDatabaseEnv();
  runCompose(["up", "-d", "--wait"]);
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await withDatabaseLifecycleLock(client, async () => {
      await assertComposeDatabaseMatches(client);
      await assertNoPendingLegacyImport(client);
      await applyMigrations(client);
      await assertNoPendingLegacyImport(client);
      await grantLegacyImportReceiptVisibility(client);
      await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
      await seedEmptyDatabase(client);
    });
  });
}

async function backupDatabase() {
  const env = await readLocalDatabaseEnv();
  await withClient(env.DATABASE_ADMIN_URL, assertComposeDatabaseMatches);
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
        env: composeEnvironment(),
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

async function runRestore(
  args,
  archivePath,
  { captureStdout = false, onStdoutLine } = {},
) {
  return await new Promise((resolvePromise, rejectPromise) => {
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
        stdio: [
          "pipe",
          captureStdout || onStdoutLine ? "pipe" : "ignore",
          "pipe",
        ],
        env: composeEnvironment(),
      },
    );
    let stderr = "";
    let stdout = "";
    let pendingLineParts = [];
    let streamError;
    const archiveStream = createReadStream(archivePath);
    const archiveStreamClosed = new Promise((resolve) => {
      archiveStream.once("close", resolve);
    });
    const childCompletion = waitForChildClose(child, {
      onCancel: () => archiveStream.destroy(),
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    if (captureStdout || onStdoutLine) {
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        if (captureStdout) stdout += chunk;
        if (onStdoutLine) {
          let start = 0;
          while (true) {
            const newline = chunk.indexOf("\n", start);
            if (newline === -1) {
              if (start < chunk.length) {
                pendingLineParts.push(chunk.slice(start));
              }
              break;
            }
            pendingLineParts.push(chunk.slice(start, newline));
            let line = pendingLineParts.join("");
            pendingLineParts = [];
            if (line.endsWith("\r")) line = line.slice(0, -1);
            onStdoutLine(line);
            start = newline + 1;
          }
        }
      });
    }
    child.stdin.on("error", (error) => {
      if (error?.code === "EPIPE") return;
      streamError = new Error(
        "No se pudo enviar la copia al restaurador PostgreSQL.",
      );
      child.kill("SIGTERM");
    });
    childCompletion
      .then(async ({ code }) => {
        archiveStream.destroy();
        await archiveStreamClosed;
        if (pendingLineParts.length > 0 && onStdoutLine) {
          onStdoutLine(pendingLineParts.join(""));
        }
        if (streamError) throw streamError;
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
      })
      .catch(async (error) => {
        archiveStream.destroy();
        await archiveStreamClosed;
        rejectPromise(error);
      });
    archiveStream
      .on("error", () => {
        streamError = new Error("No se pudo leer la copia desde el disco.");
        child.kill("SIGTERM");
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

async function hashArchive(archivePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archivePath)) hash.update(chunk);
  return hash.digest("hex");
}

async function readArchiveTableRowCounts(archivePath, tables) {
  const allowedTables = new Set(tables);
  const counts = Object.fromEntries(tables.map((table) => [table, 0]));
  const observedTables = new Set();
  let currentTable = null;
  await runRestore(
    [
      "pg_restore",
      "--data-only",
      "--schema=buqfit",
      "--no-owner",
      "--no-acl",
      "--file=-",
    ],
    archivePath,
    {
      onStdoutLine(line) {
        const copy = line.match(
          /^COPY (?:buqfit\.|"buqfit"\.)(?:"([^"]+)"|([a-z0-9_]+)) \(/,
        );
        if (copy) {
          const table = copy[1] ?? copy[2];
          currentTable = allowedTables.has(table) ? table : null;
          if (currentTable) observedTables.add(currentTable);
          return;
        }
        if (!currentTable) return;
        if (line === "\\.") currentTable = null;
        else counts[currentTable] += 1;
      },
    },
  );
  const missingTables = missingArchiveTables(tables, observedTables);
  if (missingTables.length > 0) {
    throw new Error(
      "El respaldo no contiene bloques de datos compatibles para todas las tablas. No se inicia la importación.",
    );
  }
  return counts;
}

async function readTableRowCounts(client, tables) {
  const counts = {};
  for (const table of tables) {
    const safeName = table.replaceAll('"', '""');
    const result = await client.query(
      `SELECT count(*)::text AS count FROM buqfit."${safeName}"`,
    );
    counts[table] = Number(result.rows[0].count);
  }
  return counts;
}

async function assertForeignKeysValidated(client) {
  const result = await client.query(
    `SELECT count(*)::integer AS count
       FROM pg_constraint
      WHERE contype='f' AND connamespace='buqfit'::regnamespace
        AND NOT convalidated`,
  );
  if (result.rows[0].count > 0) {
    throw new Error(
      "La importación dejó relaciones de clave foránea sin validar.",
    );
  }
}

async function withPrivateArchiveSnapshot(sourcePath, callback) {
  const directory = await mkdtemp(join(tmpdir(), "buqfit-legacy-import-"));
  const snapshotPath = join(directory, "source.dump");
  try {
    await pipeline(
      createReadStream(sourcePath),
      createWriteStream(snapshotPath, { flags: "wx", mode: 0o600 }),
    );
    await chmod(snapshotPath, 0o600);
    const snapshotStat = await stat(snapshotPath);
    if (!snapshotStat.isFile() || snapshotStat.size === 0) {
      throw new Error(
        "No se pudo crear una copia temporal válida del respaldo.",
      );
    }
    return await callback(snapshotPath);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
  return withPrivateArchiveSnapshot(archivePath, importLegacySnapshot);
}

async function importLegacySnapshot(archivePath) {
  await ensureLocalDatabaseEnv();
  runCompose(["up", "-d", "--wait"]);
  const restoreList = await runRestore(["pg_restore", "--list"], archivePath, {
    captureStdout: true,
  });
  const archiveTables = readArchiveTableDataEntries(restoreList);
  const archiveSha256 = await hashArchive(archivePath);
  const env = await readLocalDatabaseEnv();
  await withClient(env.DATABASE_ADMIN_URL, async (client) => {
    await withDatabaseLifecycleLock(client, async () => {
      const targetSystemIdentifier = await assertComposeDatabaseMatches(client);
      const resumingPendingImport = await prepareLegacyImportMigration(
        client,
        archiveSha256,
      );
      if (!resumingPendingImport) await applyMigrations(client);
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

      const archiveRowCounts = await readArchiveTableRowCounts(
        archivePath,
        dataTables,
      );
      await client.query(`CREATE TABLE IF NOT EXISTS public.buqfit_legacy_imports (
        archive_sha256 text PRIMARY KEY,
        target_system_identifier text NOT NULL,
        table_row_counts jsonb NOT NULL,
        status text NOT NULL CHECK (status IN ('pending','completed')),
        started_at timestamptz NOT NULL DEFAULT now(),
        completed_at timestamptz
      )`);
      await client.query(
        "GRANT SELECT (status) ON public.buqfit_legacy_imports TO buqfit_runtime",
      );
      const existingReceipt = await client.query(
        `SELECT target_system_identifier,table_row_counts,status
           FROM public.buqfit_legacy_imports WHERE archive_sha256=$1`,
        [archiveSha256],
      );
      const receipt = existingReceipt.rows[0];
      let keepRuntimeRoleDisabled = receipt?.status === "pending";
      let runtimeRoleLoginRestored = false;
      if (
        receipt &&
        receipt.target_system_identifier !== targetSystemIdentifier
      ) {
        throw new Error(
          "Este respaldo ya está asociado a otra instancia PostgreSQL. No se repetirá la importación en este destino.",
        );
      }
      if (
        receipt &&
        !rowCountsMatch(receipt.table_row_counts, archiveRowCounts)
      ) {
        throw new Error(
          "Los recuentos guardados para este respaldo no coinciden con el archivo actual. No se modificarán datos.",
        );
      }
      if (receipt?.status === "completed") {
        await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
        process.stdout.write(
          "Este respaldo ya consta como importado en esta instancia PostgreSQL; no se ha repetido la carga.\n",
        );
        return;
      }

      try {
        if (!keepRuntimeRoleDisabled) {
          await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD, {
            login: false,
          });
        }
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

        if (receipt) {
          const currentRowCounts = await readTableRowCounts(client, dataTables);
          if (rowCountsMatch(archiveRowCounts, currentRowCounts)) {
            await assertForeignKeysValidated(client);
            await finalizeLegacyImport(client, archiveSha256, () =>
              configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD),
            );
            keepRuntimeRoleDisabled = false;
            runtimeRoleLoginRestored = true;
            process.stdout.write(
              "La importación anterior había terminado antes de interrumpirse. Se verificaron sus recuentos y relaciones, y se confirmó el recibo sin volver a cargar datos.\n",
            );
            return;
          }
          if (Object.values(currentRowCounts).some((count) => count > 0)) {
            throw new Error(
              "Hay datos, pero no coinciden con el recibo de una importación interrumpida. Conserva la base y el respaldo para una revisión manual; no borres datos.",
            );
          }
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

        if (!receipt) {
          await client.query(
            `INSERT INTO public.buqfit_legacy_imports
               (archive_sha256,target_system_identifier,table_row_counts,status)
             VALUES($1,$2,$3::jsonb,'pending')`,
            [
              archiveSha256,
              targetSystemIdentifier,
              JSON.stringify(archiveRowCounts),
            ],
          );
          keepRuntimeRoleDisabled = true;
        }

        try {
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
        } catch (restoreError) {
          let recovered = false;
          let recoveryFailed = false;
          try {
            recovered = await recoverEmptyFailedLegacyImport({
              client,
              archiveSha256,
              readRowCounts: () => readTableRowCounts(client, dataTables),
              enableRuntimeLogin: () =>
                configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD),
            });
          } catch {
            recoveryFailed = true;
          }

          if (recovered) {
            keepRuntimeRoleDisabled = false;
            runtimeRoleLoginRestored = true;
            process.stderr.write(
              "La transacción fallida se revirtió y todas las tablas importadas están vacías. Se retiró el recibo pendiente y se rehabilitó el rol de la API. Corrige la causa antes de volver a importar el mismo respaldo.\n",
            );
          } else if (recoveryFailed) {
            process.stderr.write(
              "No se pudo confirmar el estado de la recuperación. Comprueba el recibo y el acceso del rol de la API antes de continuar. No borres datos.\n",
            );
          } else {
            process.stderr.write(
              "La restauración falló y no se pudieron confirmar vacías todas las tablas importadas. Se conserva el recibo pendiente y el rol de la API permanece deshabilitado. No borres datos.\n",
            );
          }

          throw restoreError;
        }

        const restoredRowCounts = await readTableRowCounts(client, dataTables);
        if (!rowCountsMatch(archiveRowCounts, restoredRowCounts)) {
          throw new Error(
            "Los recuentos restaurados no coinciden con el respaldo. El recibo queda pendiente para poder verificar o recuperar la operación sin borrar datos.",
          );
        }
        await assertForeignKeysValidated(client);
        await finalizeLegacyImport(client, archiveSha256, () =>
          configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD),
        );
        keepRuntimeRoleDisabled = false;
        runtimeRoleLoginRestored = true;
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
        if (!keepRuntimeRoleDisabled && !runtimeRoleLoginRestored) {
          await configureRuntimeRole(client, env.BUQFIT_RUNTIME_PASSWORD);
        }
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
  if (error instanceof ProcessCancelledError) {
    process.stderr.write(`Importación cancelada por ${error.signal}.\n`);
    process.exitCode = error.exitCode;
  } else {
    process.stderr.write(
      `${error instanceof Error ? error.message : "Error inesperado en PostgreSQL local."}\n`,
    );
    process.exitCode = 1;
  }
}
