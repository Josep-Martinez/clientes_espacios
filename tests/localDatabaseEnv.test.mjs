import assert from "node:assert/strict";
import { test } from "node:test";
import { withDatabaseLifecycleLock } from "../scripts/lib/databaseLocks.mjs";
import { requireLoopbackUrl } from "../scripts/lib/localDatabase.mjs";

test("accepts a generated loopback PostgreSQL URL", () => {
  assert.equal(
    requireLoopbackUrl(
      "postgresql://buqfit_runtime:example@127.0.0.1:55432/buqfit",
      "DATABASE_URL",
    ).hostname,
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
          `postgresql://buqfit_runtime:example@127.0.0.1:55432/buqfit?${parameter}`,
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
        "postgresql://buqfit_runtime:example@db.example:5432/buqfit",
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
