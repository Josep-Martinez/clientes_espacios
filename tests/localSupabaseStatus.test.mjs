import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describeLocalSupabaseStatusFailure,
  parseStatusEnv,
  requireLoopbackUrl,
} from "../scripts/lib/localSupabaseStatus.mjs";

test("distingue Docker inaccesible sin mostrar la salida de la CLI", () => {
  const message = describeLocalSupabaseStatusFailure(
    "permission denied while trying to connect to the docker API at unix:///private/docker.sock",
  );
  assert.match(message, /Docker Desktop.*docker info/);
  assert.doesNotMatch(message, /private|docker\.sock/);
});

test("indica cómo recuperar Supabase si se ha detenido", () => {
  assert.match(
    describeLocalSupabaseStatusFailure("supabase_db_buqfit is not running"),
    /pnpm db:start/,
  );
});

test("parseStatusEnv lee variables emitidas por Supabase CLI", () => {
  assert.deepEqual(
    parseStatusEnv("API_URL='http://127.0.0.1:55431'\nANON_KEY=local-key\n"),
    {
      API_URL: "http://127.0.0.1:55431",
      ANON_KEY: "local-key",
    },
  );
});

test("requireLoopbackUrl admite solo hosts de loopback", () => {
  assert.equal(
    requireLoopbackUrl("postgresql://localhost:55432/postgres", "DB").hostname,
    "localhost",
  );
  assert.throws(
    () =>
      requireLoopbackUrl(
        "https://buqfit.example.supabase.co",
        "La URL de Supabase",
      ),
    /loopback/,
  );
});
