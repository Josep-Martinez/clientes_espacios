import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

if (!existsSync(".env.local")) {
  process.stdout.write("Configurando credenciales locales de BuqFit…\n");
  const setup = spawnSync(pnpmCommand, ["local:env"], {
    cwd: process.cwd(),
    env: process.env,
    shell: process.platform === "win32",
    stdio: "inherit",
  });
  if (setup.status !== 0) {
    if (setup.error) {
      process.stderr.write(
        `No se pudo ejecutar local:env. ${setup.error.message}\n`,
      );
    }
    process.exit(setup.status ?? 1);
  }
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

async function isBuqFitApiAvailable() {
  const apiUrl = `http://127.0.0.1:${process.env.API_PORT ?? 3001}/api/health`;
  const response = await fetch(apiUrl, {
    signal: AbortSignal.timeout(500),
  });
  if (!response.ok) return false;
  const payload = await response.json();
  return payload?.success === true && payload?.data?.service === "BuqFit API";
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

let reuseApi = false;
let reuseWeb = false;
try {
  reuseApi = await isBuqFitApiAvailable();
} catch {
  // No API is listening yet; start the normal local server below.
}
try {
  reuseWeb = await isBuqFitWebAvailable();
} catch {
  // No BuqFit web server is listening yet; start Vite below.
}

if (reuseApi) {
  process.stdout.write(
    `API BuqFit ya disponible en 127.0.0.1:${process.env.API_PORT ?? 3001}; se reutiliza.\n`,
  );
}
if (reuseWeb) {
  process.stdout.write(
    `BuqFit web ya disponible en 127.0.0.1:${process.env.VITE_PORT ?? 5173}; se reutiliza.\n`,
  );
}

const scripts = [
  ...(reuseApi ? [] : ["dev:api"]),
  ...(reuseWeb ? [] : ["dev:web"]),
];
if (scripts.length === 0) process.exit(0);

const children = scripts.map((script) =>
  spawn(pnpmCommand, ["run", script], {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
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
