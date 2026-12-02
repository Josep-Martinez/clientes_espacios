import { randomBytes } from "node:crypto";
import { chmod, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import {
  readLocalSupabaseStatus,
  requireLoopbackUrl,
} from "./lib/localSupabaseStatus.mjs";

const { Client } = pg;

let adminUrl;
try {
  const status = readLocalSupabaseStatus();
  const migrationUrl = status.DB_URL ?? status.DATABASE_URL;
  if (!migrationUrl) throw new Error("Supabase CLI no devolvió DB_URL.");
  adminUrl = requireLoopbackUrl(migrationUrl, "La URL de PostgreSQL");
} catch (error) {
  process.stderr.write(`No se pudo configurar .env.local. ${error.message}\n`);
  process.exit(1);
}

const password = randomBytes(32).toString("hex");
const client = new Client({
  connectionString: adminUrl.toString(),
  connectionTimeoutMillis: 5_000,
});

try {
  await client.connect();
  const { rows } = await client.query(
    "SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', $1::text, $2::text) AS command",
    ["buqfit_runtime", password],
  );
  await client.query(rows[0].command);
} catch (error) {
  const detail = error instanceof Error ? ` ${error.message}` : "";
  process.stderr.write(
    `No se pudo configurar la credencial de ejecución buqfit_runtime.${detail} Comprueba que la migración ya se aplicó.\n`,
  );
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}

if (process.exitCode) process.exit();

const runtimeUrl = new URL(adminUrl);
runtimeUrl.username = "buqfit_runtime";
runtimeUrl.password = password;
const localEnv = [
  "# Generated locally. Do not commit or copy these credentials to VITE_* variables.",
  `DATABASE_URL=${runtimeUrl.toString()}`,
  "NODE_ENV=development",
  "API_HOST=127.0.0.1",
  "API_PORT=3001",
  "BUQFIT_DEV_PROFILES=true",
  "BUQFIT_PAYMENT_MODE=fake",
  "SESSION_TTL_HOURS=168",
  "",
].join("\n");
const target = resolve(process.cwd(), ".env.local");
await writeFile(target, localEnv, { mode: 0o600 });
await chmod(target, 0o600);
process.stdout.write(
  "Entorno local escrito en .env.local; la API usará buqfit_runtime.\n",
);
