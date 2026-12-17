import { randomUUID } from "node:crypto";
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
  const marker = `buqfit-identity-${randomUUID()}`;
  await client.query("SELECT set_config('application_name',$1,false)", [
    marker,
  ]);
  try {
    const database = await client.query(
      "SELECT system_identifier::text, pg_backend_pid()::text AS backend_pid FROM pg_control_system()",
    );
    const backendPid = database.rows[0]?.backend_pid;
    if (!/^\d+$/.test(backendPid ?? "")) {
      throw new Error(
        "No se pudo comprobar la sesión PostgreSQL seleccionada por DATABASE_ADMIN_URL.",
      );
    }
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
        "-F",
        "|",
        "-U",
        "postgres",
        "-d",
        "buqfit",
        "-c",
        `SELECT system_identifier::text, EXISTS (
           SELECT 1 FROM pg_stat_activity
            WHERE pid=${backendPid} AND datname='buqfit'
              AND usename='postgres' AND application_name='${marker}'
         )::text FROM pg_control_system()`,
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
    const [composeIdentifier, sameActiveSession] = result.stdout
      .trim()
      .split("|");
    if (
      database.rows[0]?.system_identifier !== composeIdentifier ||
      sameActiveSession !== "true"
    ) {
      throw new Error(
        "DATABASE_ADMIN_URL y Docker Compose no apuntan al mismo servidor PostgreSQL activo. No se modificarán datos.",
      );
    }
    return composeIdentifier;
  } finally {
    await client.query("SELECT set_config('application_name','',false)");
  }
}
