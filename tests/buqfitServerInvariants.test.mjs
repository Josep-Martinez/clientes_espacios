import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertBookableDate,
  createLocalInterval,
  isDateKey,
  madridLocalInstant,
} from "../server/availability.ts";
import {
  applyLocalEnvironment,
  assertDevelopmentDatabaseUrl,
} from "../server/config.ts";
import { createPool } from "../server/db.ts";

function makeDatabaseUrl({
  username = "buqfit_runtime",
  password = "runtime",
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

describe("BuqFit local date and time invariants", () => {
  it("preserves the inherited database choice and removes administrator secrets", () => {
    const inheritedDatabaseUrl = makeDatabaseUrl({ port: "55433" });
    const environment = {
      NODE_ENV: "development",
      DATABASE_URL: inheritedDatabaseUrl,
      DATABASE_ADMIN_URL: makeDatabaseUrl({
        username: "postgres",
        password: "admin",
      }),
      POSTGRES_PASSWORD: "admin",
      BUQFIT_RUNTIME_PASSWORD: "runtime",
    };
    applyLocalEnvironment(
      [
        `DATABASE_URL=${makeDatabaseUrl()}`,
        `DATABASE_ADMIN_URL=${makeDatabaseUrl({ username: "postgres", password: "admin" })}`,
        "POSTGRES_PASSWORD=admin",
        "BUQFIT_RUNTIME_PASSWORD=runtime",
      ].join("\n"),
      environment,
    );

    assert.equal(environment.DATABASE_URL, inheritedDatabaseUrl);
    assert.doesNotThrow(() =>
      assertDevelopmentDatabaseUrl(environment.DATABASE_URL),
    );
    assert.equal(environment.DATABASE_ADMIN_URL, undefined);
    assert.equal(environment.POSTGRES_PASSWORD, undefined);
    assert.equal(environment.BUQFIT_RUNTIME_PASSWORD, undefined);
  });

  it("uses the local database URL when the process has not selected one", () => {
    const localDatabaseUrl = makeDatabaseUrl({ port: "55432" });
    const environment = { NODE_ENV: "development" };

    applyLocalEnvironment(`DATABASE_URL=${localDatabaseUrl}`, environment);

    assert.equal(environment.DATABASE_URL, localDatabaseUrl);
    assert.doesNotThrow(() =>
      assertDevelopmentDatabaseUrl(environment.DATABASE_URL),
    );
  });

  it("rejects development database URL query parameters", () => {
    assert.throws(
      () =>
        assertDevelopmentDatabaseUrl(
          makeDatabaseUrl({ query: { host: "remote.example" } }),
        ),
      /without query parameters/,
    );
  });

  it("does not replace a production database URL with the local value", () => {
    const environment = {
      DATABASE_URL: makeDatabaseUrl({
        password: "prod",
        host: "db.example",
        port: "5432",
      }),
    };
    applyLocalEnvironment(
      [
        "NODE_ENV=production",
        `DATABASE_URL=${makeDatabaseUrl({ password: "local" })}`,
      ].join("\n"),
      environment,
    );

    assert.equal(
      environment.DATABASE_URL,
      makeDatabaseUrl({ password: "prod", host: "db.example", port: "5432" }),
    );
  });

  it("normalizes quoted NODE_ENV before choosing the database URL", () => {
    const productionDatabaseUrl = makeDatabaseUrl({
      password: "prod",
      host: "db.example",
      port: "5432",
    });
    const environment = { DATABASE_URL: productionDatabaseUrl };

    applyLocalEnvironment(
      [
        'NODE_ENV="production"',
        `DATABASE_URL=${makeDatabaseUrl({ password: "local" })}`,
      ].join("\n"),
      environment,
    );

    assert.equal(environment.NODE_ENV, "production");
    assert.equal(environment.DATABASE_URL, productionDatabaseUrl);
  });

  it("uses the last duplicate environment-file entry consistently", () => {
    const productionDatabaseUrl = makeDatabaseUrl({
      password: "prod",
      host: "db.example",
      port: "5432",
    });
    const environment = { DATABASE_URL: productionDatabaseUrl };

    applyLocalEnvironment(
      [
        "NODE_ENV=development",
        "NODE_ENV='production'",
        "API_PORT=3001",
        "API_PORT=4000",
        `DATABASE_URL=${makeDatabaseUrl({ password: "local" })}`,
      ].join("\n"),
      environment,
    );

    assert.equal(environment.NODE_ENV, "production");
    assert.equal(environment.API_PORT, "4000");
    assert.equal(environment.DATABASE_URL, productionDatabaseUrl);
  });

  it("strips unquoted inline comments and preserves hashes inside quoted values", () => {
    const environment = { API_PORT: "4010" };

    applyLocalEnvironment(
      [
        "API_HOST=localhost # local address",
        'APP_ORIGINS="http://127.0.0.1:5173/#keep" # local origin',
        "API_PORT=3001 # default port",
      ].join("\n"),
      environment,
    );

    assert.equal(environment.API_HOST, "localhost");
    assert.equal(environment.APP_ORIGINS, "http://127.0.0.1:5173/#keep");
    assert.equal(environment.API_PORT, "4010");
  });

  it("rejects calendar dates that PostgreSQL would otherwise reject later", () => {
    assert.equal(isDateKey("2026-02-28"), true);
    assert.equal(isDateKey("2026-02-30"), false);
    assert.equal(isDateKey("not-a-date"), false);
  });

  it("accepts tomorrow through the 90-day limit and rejects dates outside the booking window", () => {
    const now = new Date("2026-11-24T12:00:00.000Z");
    assert.doesNotThrow(() => assertBookableDate("2026-11-25", now));
    assert.doesNotThrow(() => assertBookableDate("2027-02-22", now));
    assert.throws(
      () => assertBookableDate("2026-11-24", now),
      (error) => error.code === "date_out_of_range",
    );
    assert.throws(
      () => assertBookableDate("2027-02-23", now),
      (error) => error.code === "date_out_of_range",
    );
    assert.throws(
      () => assertBookableDate("2026-02-30", now),
      (error) => error.code === "invalid_date",
    );
  });

  it("rejects nonexistent and ambiguous Europe/Madrid wall times", () => {
    assert.throws(
      () => madridLocalInstant("2026-03-29", 150),
      (error) => error.code === "nonexistent_local_time",
    );
    assert.throws(
      () => madridLocalInstant("2026-10-25", 150),
      (error) => error.code === "ambiguous_local_time",
    );
  });

  it("converts a real Madrid time and carries an interval ending at midnight to the next date", () => {
    const interval = createLocalInterval("2026-11-24", 1380, 60);
    assert.equal(interval.startsAt.toISOString(), "2026-11-24T22:00:00.000Z");
    assert.equal(interval.endsAt.toISOString(), "2026-11-24T23:00:00.000Z");
    assert.equal(interval.endMinute, 1440);
    assert.throws(
      () => createLocalInterval("2026-02-30", 600, 60),
      (error) => error.code === "invalid_interval",
    );
  });

  it("handles idle PostgreSQL pool errors without crashing the API process", async () => {
    const databaseUrl = ["postgres:", "//127.0.0.1:55432/postgres"].join("");
    const pool = createPool({
      nodeEnv: "test",
      host: "127.0.0.1",
      port: 3001,
      databaseUrl,

      devProfiles: true,
      paymentMode: "fake",
      sessionTtlHours: 168,
      appOrigins: ["http://127.0.0.1:5173"],
    });
    try {
      assert.equal(pool.listenerCount("error") > 0, true);
      const originalConsoleError = console.error;
      const logged = [];
      console.error = (...args) => logged.push(args);
      try {
        assert.doesNotThrow(() =>
          pool.emit(
            "error",
            Object.assign(new Error("terminating connection"), {
              code: "57P01",
            }),
          ),
        );
        assert.deepEqual(logged, [["BuqFit DB pool error:", "57P01"]]);
      } finally {
        console.error = originalConsoleError;
      }
    } finally {
      await pool.end();
    }
  });
});
