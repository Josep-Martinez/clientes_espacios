import { createApp } from "./app.ts";
import { readServerConfig } from "./config.ts";
import { createPool } from "./db.ts";

const config = readServerConfig();
const pool = createPool(config);
const app = createApp(pool, config);

try {
  await pool.query("SELECT 1 FROM buqfit.actors LIMIT 1");
  await app.listen({ host: config.host, port: config.port });
  process.stdout.write(
    `BuqFit API disponible en http://${config.host}:${config.port}\n`,
  );
} catch (error) {
  const code = error instanceof Error && "code" in error ? error.code : null;
  let detail =
    "Comprueba el estado de Supabase local y la configuración de .env.local.";
  if (code === "28P01") {
    detail =
      "PostgreSQL rechazó la credencial de la API. Ejecuta `pnpm local:env` y vuelve a arrancar.";
  } else if (code === "EADDRINUSE") {
    detail = `El puerto ${config.port} está ocupado. Libera el puerto y vuelve a arrancar.`;
  } else if (code === "42P01" || code === "3F000") {
    detail =
      "Faltan objetos del esquema local. Ejecuta `pnpm exec supabase migration up --local`.";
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
