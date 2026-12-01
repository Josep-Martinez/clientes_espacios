import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const pnpm = isWindows ? "pnpm.cmd" : "pnpm";
const audit = spawnSync(pnpm, ["audit", "--audit-level", "high"], {
  cwd: process.cwd(),
  stdio: "inherit",
  shell: isWindows,
});
if (audit.error || audit.status !== 0) {
  process.stderr.write(
    "La auditoría de dependencias encontró un bloqueo o no pudo completarse.\n",
  );
  process.exit(audit.status ?? 1);
}

const trackedFiles = spawnSync("git", ["ls-files", "-z"], {
  cwd: process.cwd(),
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
});
if (trackedFiles.error || trackedFiles.status !== 0) {
  process.stderr.write(
    "No se pudo identificar los archivos versionados para analizar secretos.\n",
  );
  process.exit(trackedFiles.status ?? 1);
}

const secretLintTargets = trackedFiles.stdout
  .split("\0")
  .filter((path) => path.length > 0);
const secretScan = spawnSync(
  pnpm,
  ["exec", "secretlint", "--format", "json", ...secretLintTargets],
  {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: isWindows,
    maxBuffer: 10 * 1024 * 1024,
  },
);
if (secretScan.error || secretScan.status !== 0) {
  try {
    const reports = JSON.parse(secretScan.stdout);
    for (const report of Array.isArray(reports) ? reports : []) {
      for (const finding of report.messages ?? []) {
        process.stderr.write(
          `${report.filePath}:${finding.line ?? 0}:${finding.column ?? 0} (${finding.ruleId ?? "secretlint"})\n`,
        );
      }
    }
  } catch {
    // Keep diagnostics redacted if the selected formatter returns unexpected output.
  }
  process.stderr.write(
    "El análisis de secretos detectó una posible credencial en archivos versionados o no pudo completarse. Este job oculta el contenido coincidente.\n",
  );
  process.exit(secretScan.status ?? 1);
}
process.stdout.write(
  "Auditoría de dependencias y análisis de secretos completados.\n",
);
