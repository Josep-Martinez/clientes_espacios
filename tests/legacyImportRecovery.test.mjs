import assert from "node:assert/strict";
import { test } from "node:test";
import { recoverEmptyFailedLegacyImport } from "../scripts/lib/legacyImportRecovery.mjs";

function makeClient({ rowCount = 1 } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql: sql.trim().replace(/\s+/g, " "), values });
      return { rowCount };
    },
  };
}

test("clears a pending receipt and enables runtime only after empty counts", async () => {
  const client = makeClient();
  const calls = [];
  const recovered = await recoverEmptyFailedLegacyImport({
    client,
    archiveSha256: "archive-hash",
    readRowCounts: async () => ({ actors: 0, orders: 0 }),
    enableRuntimeLogin: async () => calls.push("enable-login"),
  });

  assert.equal(recovered, true);
  assert.deepEqual(calls, ["enable-login"]);
  assert.deepEqual(
    client.calls.map(({ sql }) => sql),
    [
      "BEGIN",
      "DELETE FROM public.buqfit_legacy_imports WHERE archive_sha256=$1 AND status='pending'",
      "COMMIT",
    ],
  );
  assert.deepEqual(client.calls[1].values, ["archive-hash"]);
});

test("keeps the receipt and runtime disabled when any imported table has rows", async () => {
  const client = makeClient();
  let loginEnabled = false;
  const recovered = await recoverEmptyFailedLegacyImport({
    client,
    archiveSha256: "archive-hash",
    readRowCounts: async () => ({ actors: 1, orders: 0 }),
    enableRuntimeLogin: async () => {
      loginEnabled = true;
    },
  });

  assert.equal(recovered, false);
  assert.equal(loginEnabled, false);
  assert.deepEqual(client.calls, []);
});

test("rolls back receipt deletion when runtime login cannot be enabled", async () => {
  const client = makeClient();

  await assert.rejects(
    recoverEmptyFailedLegacyImport({
      client,
      archiveSha256: "archive-hash",
      readRowCounts: async () => ({ actors: 0 }),
      enableRuntimeLogin: async () => {
        throw new Error("login failed");
      },
    }),
    /login failed/,
  );

  assert.deepEqual(
    client.calls.map(({ sql }) => sql),
    [
      "BEGIN",
      "DELETE FROM public.buqfit_legacy_imports WHERE archive_sha256=$1 AND status='pending'",
      "ROLLBACK",
    ],
  );
});
