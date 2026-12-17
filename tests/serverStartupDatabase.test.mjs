import assert from "node:assert/strict";
import { test } from "node:test";
import { readActorsForStartup } from "../server/startupDatabase.ts";

test("classifies actor-table SELECT permission failures separately", async () => {
  const postgresError = Object.assign(new Error("permission denied"), {
    code: "42501",
  });

  await assert.rejects(
    readActorsForStartup(async () => {
      throw postgresError;
    }),
    (error) => {
      assert.equal(error.code, "BUQFIT_ACTORS_PERMISSION");
      assert.equal(error.cause, postgresError);
      return true;
    },
  );
});

test("preserves unrelated actor-query failures", async () => {
  const postgresError = Object.assign(new Error("database unavailable"), {
    code: "57P03",
  });

  await assert.rejects(
    readActorsForStartup(async () => {
      throw postgresError;
    }),
    (error) => error === postgresError,
  );
});
