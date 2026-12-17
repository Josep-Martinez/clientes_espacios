import { spawn, spawnSync } from "node:child_process";
import {
  localApiEnvironment,
  localWebEnvironment,
  resolveApiPort,
} from "./lib/localDevPorts.mjs";
import { readLocalDatabaseEnv } from "./lib/localDatabase.mjs";

const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const apiPort = await resolveApiPort();

process.stdout.write("Preparando PostgreSQL local con Docker…\n");
const database = spawnSync(pnpmCommand, ["run", "db:start"], {
  cwd: process.cwd(),
  env: process.env,
  shell: process.platform === "win32",
  stdio: "inherit",
});
if (database.status !== 0) {
  if (database.error) {
    process.stderr.write(
      `No se pudo iniciar PostgreSQL. ${database.error.message}\n`,
    );
  }
  process.exit(database.status ?? 1);
}
const { DATABASE_URL: localDatabaseUrl } = await readLocalDatabaseEnv();

async function isBuqFitApiAvailable() {
  const apiUrl = `http://127.0.0.1:${apiPort}/api/health`;
  const response = await fetch(apiUrl, {
    signal: AbortSignal.timeout(500),
  });
  if (!response.ok) return false;
  const payload = await response.json();
  return payload?.success === true && payload?.data?.service === "BuqFit API";
}

try {
  if (await isBuqFitApiAvailable()) {
    process.stderr.write(
      `Ya hay una API BuqFit en 127.0.0.1:${apiPort}. Detén ese proceso y vuelve a ejecutar pnpm dev para asegurar que la API use la base recién preparada.\n`,
    );
    process.exit(1);
  }
} catch {
  // No API is listening yet; start the normal local server below.
}

async function isBuqFitWebAvailable() {
  const webUrl = `http://127.0.0.1:${process.env.VITE_PORT ?? 5173}/`;
  const response = await fetch(webUrl, {
    signal: AbortSignal.timeout(500),
  });
  if (!response.ok) return false;
  const html = await response.text();
  return html.includes("BuqFit") && html.includes("/src/main.tsx");
}

try {
  if (await isBuqFitWebAvailable()) {
    process.stderr.write(
      `Ya hay una web BuqFit en 127.0.0.1:${process.env.VITE_PORT ?? 5173}. Detén ese proceso y vuelve a ejecutar pnpm dev para asegurar que la web use la API recién iniciada.\n`,
    );
    process.exit(1);
  }
} catch {
  // No BuqFit web server is listening yet; start Vite below.
}

process.stdout.write("Actualizando reservas demo del calendario local…\n");
const calendarRefresh = spawnSync(
  pnpmCommand,
  ["run", "local:calendar:refresh"],
  {
    cwd: process.cwd(),
    env: process.env,
    shell: process.platform === "win32",
    stdio: "inherit",
  },
);
if (calendarRefresh.status !== 0) {
  if (calendarRefresh.error) {
    process.stderr.write(
      `No se pudo ejecutar el refresco del calendario. ${calendarRefresh.error.message}\n`,
    );
  }
  process.exit(calendarRefresh.status ?? 1);
}

const scripts = ["dev:api", "dev:web"];

const apiEnvironment = localApiEnvironment(
  process.env,
  apiPort,
  localDatabaseUrl,
);
const webEnvironment = localWebEnvironment(process.env, apiPort);

const children = scripts.map((script) =>
  spawn(pnpmCommand, ["run", script], {
    cwd: process.cwd(),
    stdio: "inherit",
    env: script === "dev:api" ? apiEnvironment : webEnvironment,
    shell: process.platform === "win32",
  }),
);

let stopping = false;
function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill(signal);
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
for (const child of children) {
  child.on("error", (error) => {
    process.stderr.write(
      `No se pudo iniciar un proceso local: ${error.message}\n`,
    );
    process.exitCode = 1;
    stop();
  });
  child.on("exit", (code, signal) => {
    if (stopping || (code === 0 && !signal)) return;
    process.exitCode = code ?? 1;
    stop();
  });
}
