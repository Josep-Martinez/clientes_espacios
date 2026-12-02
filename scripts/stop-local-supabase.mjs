import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const projectRoot = new URL("../", import.meta.url);
const configUrl = new URL("../supabase/config.toml", import.meta.url);
const config = readFileSync(configUrl, "utf8");
const projectId = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];

if (!projectId) {
  process.stderr.write(
    "No se encontró project_id en supabase/config.toml; no se eliminarán contenedores.\n",
  );
  process.exit(1);
}

const isWindows = process.platform === "win32";
const pnpm = isWindows ? "pnpm.cmd" : "pnpm";
const stop = spawnSync(pnpm, ["exec", "supabase", "stop"], {
  cwd: projectRoot,
  env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
  shell: isWindows,
  stdio: "inherit",
});

if (stop.error || stop.status !== 0) {
  if (stop.error) {
    process.stderr.write(
      `No se pudo ejecutar Supabase CLI: ${stop.error.message}\n`,
    );
  }
  process.exit(stop.status ?? 1);
}

const label = `com.supabase.cli.project=${projectId}`;
const listed = spawnSync(
  "docker",
  ["container", "ls", "--all", "--quiet", "--filter", `label=${label}`],
  { cwd: projectRoot, encoding: "utf8" },
);

if (listed.error || listed.status !== 0) {
  process.stderr.write(
    "Supabase se detuvo, pero no se pudieron localizar sus contenedores para quitarlos de Docker Desktop.\n",
  );
  process.exit(listed.status ?? 1);
}

const containerIds = listed.stdout.trim().split(/\s+/).filter(Boolean);
if (containerIds.length === 0) {
  process.stdout.write("No quedan contenedores de Supabase para retirar.\n");
  process.exit(0);
}

const removed = spawnSync(
  "docker",
  ["container", "rm", "--force", ...containerIds],
  { cwd: projectRoot, stdio: "inherit" },
);

if (removed.error || removed.status !== 0) {
  if (removed.error) {
    process.stderr.write(
      `No se pudieron retirar los contenedores: ${removed.error.message}\n`,
    );
  }
  process.exit(removed.status ?? 1);
}

process.stdout.write(
  `Se retiraron ${containerIds.length} contenedores de Docker Desktop. Los volúmenes y los datos locales se conservan.\n`,
);
