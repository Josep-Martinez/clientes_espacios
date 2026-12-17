import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseEnvironmentValue } from "./environmentValue.mjs";

export async function resolveApiPort(
  environment = process.env,
  cwd = process.cwd(),
) {
  let value = environment.API_PORT;
  if (value === undefined) {
    try {
      const contents = await readFile(
        resolve(cwd, ".env.docker.local"),
        "utf8",
      );
      for (const line of contents.split(/\r?\n/)) {
        const match = line.match(/^API_PORT=(.*)$/);
        if (match) {
          value = parseEnvironmentValue(match[1]);
        }
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  const port = Number(value ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("API_PORT debe ser un puerto numérico entre 1 y 65535.");
  }
  return String(port);
}

export function localApiEnvironment(environment, apiPort, databaseUrl) {
  const apiEnvironment = {
    ...environment,
    API_PORT: apiPort,
    DATABASE_URL: databaseUrl,
  };
  for (const key of [
    "DATABASE_ADMIN_URL",
    "POSTGRES_PASSWORD",
    "BUQFIT_RUNTIME_PASSWORD",
  ]) {
    delete apiEnvironment[key];
  }
  return apiEnvironment;
}

export function localWebEnvironment(environment, apiPort) {
  const webEnvironment = { ...environment, API_PORT: apiPort };
  for (const key of [
    "DATABASE_URL",
    "DATABASE_ADMIN_URL",
    "POSTGRES_PASSWORD",
    "BUQFIT_RUNTIME_PASSWORD",
  ]) {
    delete webEnvironment[key];
  }
  return webEnvironment;
}
