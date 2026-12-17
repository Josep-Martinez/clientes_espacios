import { createApp } from "./app.ts";
import { readServerConfig } from "./config.ts";
import { createPool } from "./db.ts";
import { readActorsForStartup } from "./startupDatabase.ts";

const config = readServerConfig();
const pool = createPool(config);
const app = createApp(pool, config);

async function waitForDatabase(): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (true) {
    try {
      await readActorsForStartup(() =>
        pool.query("SELECT 1 FROM buqfit.actors LIMIT 1"),
      );
      await assertNoPendingLegacyImport();
      return;
    } catch (error) {
      const code =
        error instanceof Error && "code" in error ? error.code : null;
      if (
        !["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "57P03"].includes(
          String(code),
        ) ||
        Date.now() >= deadline
      ) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

async function assertNoPendingLegacyImport(): Promise<void> {
  try {
    const result = await pool.query(
      "SELECT EXISTS (SELECT 1 FROM public.buqfit_legacy_imports WHERE status='pending') AS pending",
    );
    if (result.rows[0]?.pending) {
      const error = new Error(
        "Hay una importación histórica pendiente; repite `pnpm db:import-legacy` con el mismo respaldo antes de iniciar la API.",
      );
      Object.assign(error, { code: "BUQFIT_IMPORT_PENDING" });
      throw error;
    }
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : null;
    if (code === "42P01") return;
    throw error;
  }
}

try {
  await waitForDatabase();
  await app.listen({ host: config.host, port: config.port });
  process.stdout.write(
    `BuqFit API disponible en http://${config.host}:${config.port}\n`,
  );
} catch (error) {
  const code = error instanceof Error && "code" in error ? error.code : null;
  let detail =
    "Comprueba Docker, PostgreSQL local y la configuración ignorada .env.docker.local.";
  if (
    ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "57P03"].includes(String(code))
  ) {
    detail =
      "PostgreSQL local no está listo. Ejecuta `pnpm db:start` y vuelve a arrancar la API.";
  }
  if (code === "28P01") {
    detail =
      "PostgreSQL rechazó la credencial de la API. Revisa la configuración local sin compartirla y vuelve a arrancar.";
  } else if (code === "28000") {
    detail =
      "PostgreSQL rechazó el inicio de sesión de buqfit_runtime. Si la importación histórica se interrumpió, repite `pnpm db:import-legacy` con el mismo respaldo. Si no había una importación pendiente, revisa que el rol buqfit_runtime tenga LOGIN.";
  } else if (code === "EADDRINUSE") {
    detail = `El puerto ${config.port} está ocupado. Libera el puerto y vuelve a arrancar.`;
  } else if (code === "BUQFIT_IMPORT_PENDING") {
    detail = error instanceof Error ? error.message : detail;
  } else if (code === "BUQFIT_ACTORS_PERMISSION") {
    detail =
      "La API no tiene permiso SELECT sobre buqfit.actors. Revisa los permisos del rol buqfit_runtime y vuelve a iniciar.";
  } else if (code === "42501") {
    detail =
      "La API no pudo comprobar el estado de una importación histórica. Ejecuta `pnpm db:import-legacy` con el mismo respaldo antes de arrancarla.";
  } else if (code === "42P01" || code === "3F000") {
    detail = "Faltan objetos del esquema local. Ejecuta `pnpm db:migrate`.";
  }
  process.stderr.write(`No se pudo iniciar BuqFit API. ${detail}\n`);
  await pool.end();
  process.exitCode = 1;
}

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
