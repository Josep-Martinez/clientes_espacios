import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export function composeEnvironment(environment = process.env) {
  const sanitizedEnvironment = { ...environment };
  for (const key of [
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_PORT",
  ]) {
    delete sanitizedEnvironment[key];
  }
  return sanitizedEnvironment;
}

export async function assertComposeDatabaseMatches(
  client,
  { cwd = process.cwd(), envPath = resolve(cwd, ".env.docker.local") } = {},
) {
  const database = await client.query(
    "SELECT system_identifier::text FROM pg_control_system()",
  );
  const result = spawnSync(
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
      "psql",
      "-XAtq",
      "-U",
      "postgres",
      "-d",
      "buqfit",
      "-c",
      "SELECT system_identifier FROM pg_control_system()",
    ],
    {
      cwd,
      encoding: "utf8",
      env: composeEnvironment(),
    },
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      "No se pudo comprobar la instancia PostgreSQL seleccionada por Docker Compose.",
    );
  }
  const composeIdentifier = result.stdout.trim();
  if (database.rows[0]?.system_identifier !== composeIdentifier) {
    throw new Error(
      "DATABASE_ADMIN_URL y Docker Compose apuntan a instancias PostgreSQL distintas. No se modificarán datos.",
    );
  }
  return composeIdentifier;
}
