import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  localWebEnvironment,
  resolveApiPort,
} from "../scripts/lib/localDevPorts.mjs";

test("prefers API_PORT from the process environment over local configuration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "buqfit-dev-port-"));
  try {
    await writeFile(join(directory, ".env.docker.local"), "API_PORT=3002\n");
    assert.equal(await resolveApiPort({ API_PORT: "3010" }, directory), "3010");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("uses the local API_PORT when the process environment does not define it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "buqfit-dev-port-"));
  try {
    await writeFile(
      join(directory, ".env.docker.local"),
      "DATABASE_URL=private\nAPI_PORT=3011\nPOSTGRES_PASSWORD=private\n",
    );
    assert.equal(await resolveApiPort({}, directory), "3011");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("passes the resolved API port to Vite without local database credentials", () => {
  const environment = localWebEnvironment(
    {
      API_PORT: "3001",
      DATABASE_URL: "runtime-secret",
      DATABASE_ADMIN_URL: "admin-secret",
      POSTGRES_PASSWORD: "postgres-secret",
      BUQFIT_RUNTIME_PASSWORD: "runtime-password",
      VITE_PORT: "5173",
    },
    "3012",
  );

  assert.deepEqual(environment, { API_PORT: "3012", VITE_PORT: "5173" });
});
