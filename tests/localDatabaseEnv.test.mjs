import assert from "node:assert/strict";
import { test } from "node:test";
import { withDatabaseLifecycleLock } from "../scripts/lib/databaseLocks.mjs";
import { composeEnvironment } from "../scripts/lib/localComposeDatabase.mjs";
import {
  missingArchiveTables,
  rowCountsMatch,
} from "../scripts/lib/legacyImport.mjs";
import { requireLoopbackUrl } from "../scripts/lib/localDatabase.mjs";

function makeDatabaseUrl({
  username = "buqfit_runtime",
  password = "example",
  host = "127.0.0.1",
  port = "55432",
  query,
} = {}) {
  const url = new URL(`postgresql://${host}:${port}/buqfit`);
  url.username = username;
  url.password = password;
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

test("accepts a generated loopback PostgreSQL URL", () => {
  assert.equal(
    requireLoopbackUrl(makeDatabaseUrl(), "DATABASE_URL").hostname,
    "127.0.0.1",
  );
});

test("rejects query parameters that can override a validated URL", () => {
  for (const parameter of [
    "host=remote.example",
    "port=5432",
    "user=postgres",
  ]) {
    assert.throws(
      () =>
        requireLoopbackUrl(
          makeDatabaseUrl({
            query: { [parameter.split("=")[0]]: parameter.split("=")[1] },
          }),
          "DATABASE_URL",
        ),
      /no puede incluir parámetros de conexión/,
    );
  }
});

test("rejects PostgreSQL URLs outside loopback", () => {
  assert.throws(
    () =>
      requireLoopbackUrl(
        makeDatabaseUrl({ host: "db.example", port: "5432" }),
        "DATABASE_URL",
      ),
    /loopback/,
  );
});

test("releases the lifecycle lock when an operation fails", async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows: [] };
    },
  };
  const failure = new Error("fallo esperado");

  await assert.rejects(
    withDatabaseLifecycleLock(client, async () => {
      throw failure;
    }),
    failure,
  );
  assert.deepEqual(
    calls.map(({ sql }) => sql),
    ["SELECT pg_advisory_lock($1)", "SELECT pg_advisory_unlock($1)"],
  );
  assert.equal(calls[0].values[0], calls[1].values[0]);
});

test("removes Compose variables that could override the local database", () => {
  const environment = composeEnvironment({
    POSTGRES_DB: "unexpected",
    POSTGRES_USER: "unexpected",
    POSTGRES_PASSWORD: "unexpected",
    POSTGRES_PORT: "5432",
    DATABASE_URL: "kept",
  });

  assert.deepEqual(environment, { DATABASE_URL: "kept" });
});

test("requires an archive data block for every restored table", () => {
  assert.deepEqual(
    missingArchiveTables(["actors", "orders"], new Set(["actors"])),
    ["orders"],
  );
  assert.deepEqual(
    missingArchiveTables(["actors", "orders"], new Set(["actors", "orders"])),
    [],
  );
});

test("requires exact table sets and row counts when recovering an import", () => {
  const completeCounts = { actors: 4, orders: 2 };

  assert.equal(rowCountsMatch(completeCounts, { actors: 4, orders: 2 }), true);
  assert.equal(rowCountsMatch(completeCounts, { actors: 4 }), false);
  assert.equal(rowCountsMatch(completeCounts, { actors: 4, orders: 1 }), false);
  assert.equal(rowCountsMatch({ actors: 4 }, completeCounts), false);
});
