import assert from "node:assert/strict";
import { test } from "node:test";
import { finalizeLegacyImport } from "../scripts/lib/legacyImportFinalization.mjs";

function makeClient() {
  const statements = [];
  return {
    statements,
    async query(sql) {
      statements.push(sql.trim().split(/\s+/).slice(0, 3).join(" "));
      return sql.includes("UPDATE public.buqfit_legacy_imports")
        ? { rowCount: 1 }
        : { rowCount: 0 };
    },
  };
}

test("enables runtime login before committing the completed import receipt", async () => {
  const client = makeClient();
  let loginEnabled = false;

  await finalizeLegacyImport(client, "archive-hash", async () => {
    loginEnabled = true;
    client.statements.push("ALTER ROLE buqfit_runtime WITH LOGIN");
  });

  assert.equal(loginEnabled, true);
  assert.deepEqual(client.statements.slice(-3), [
    "ALTER ROLE buqfit_runtime WITH LOGIN",
    "UPDATE public.buqfit_legacy_imports SET",
    "COMMIT",
  ]);
});

test("rolls back the receipt when runtime login cannot be restored", async () => {
  const client = makeClient();

  await assert.rejects(
    finalizeLegacyImport(client, "archive-hash", async () => {
      throw new Error("login failed");
    }),
    /login failed/,
  );

  assert.deepEqual(client.statements.slice(-1), ["ROLLBACK"]);
  assert.equal(
    client.statements.some((statement) =>
      statement.startsWith("UPDATE public.buqfit_legacy_imports"),
    ),
    false,
  );
});
