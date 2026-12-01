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
} catch {
  process.stderr.write(
    "No se pudo iniciar BuqFit API. Comprueba Supabase local, migraciones y .env.local.\n",
  );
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
