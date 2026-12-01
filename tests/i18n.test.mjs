import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import {
  API_ERROR_MESSAGES,
  detectLanguage,
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  messageKeyForErrorCode,
  resolveLanguage,
  translate,
} from "../src/i18n/core.ts";
import { en, es } from "../src/i18n/messages.ts";

const placeholders = (value) =>
  [...value.matchAll(/\{([a-zA-Z][\w]*)\}/g)].map((item) => item[1]).sort();

test("Spanish and English messages have identical, non-empty keys and placeholders", () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) {
    assert.ok(es[key].trim(), `empty Spanish translation: ${key}`);
    assert.ok(en[key].trim(), `empty English translation: ${key}`);
    assert.deepEqual(
      placeholders(es[key]),
      placeholders(en[key]),
      `placeholder mismatch: ${key}`,
    );
  }
});

test("literal i18n keys used in React views exist in the shared dictionary", async () => {
  async function files(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    return (
      await Promise.all(
        entries.map(async (entry) => {
          const path = join(directory, entry.name);
          return entry.isDirectory()
            ? files(path)
            : path.endsWith(".tsx")
              ? [path]
              : [];
        }),
      )
    ).flat();
  }
  const keys = new Set(Object.keys(en));
  const missing = [];
  for (const path of await files("src")) {
    const source = await readFile(path, "utf8");
    for (const match of source.matchAll(/\bt\(\s*["'`]([^"'`\n]+)["'`]/g)) {
      if (!keys.has(match[1])) missing.push(`${path}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("automatic language detection supports Spanish and English and falls back to English", () => {
  assert.equal(detectLanguage(["es-ES", "en-US"]), "es");
  assert.equal(detectLanguage(["en-US"]), "en");
  assert.equal(detectLanguage(["fr-FR"]), "en");
  assert.equal(resolveLanguage("auto", ["ca-ES"]), "en");
  assert.equal(resolveLanguage("es", ["en-US"]), "es");
  assert.equal(resolveLanguage("en", ["es-ES"]), "en");
  assert.equal(
    translate("en", messageKeyForErrorCode("unsupported_api_error")),
    "Something went wrong. Please try again.",
  );
});

test("interpolation and regional formatting preserve values and EUR", () => {
  assert.equal(
    translate("en", "Sesión iniciada como {name}.", { name: "Alex" }),
    "Signed in as Alex.",
  );
  assert.match(formatMoney("es", 123456), /1[.,\s]?234,56\s?€/);
  assert.match(formatMoney("en", 123456), /€1,234\.56/);
  assert.notEqual(formatNumber("es", 1.5), formatNumber("en", 1.5));
  assert.notEqual(formatPercent("es", 0.125), formatPercent("en", 0.125));
  assert.notEqual(
    formatDate("es", "2026-12-01", { day: "numeric", month: "long" }),
    formatDate("en", "2026-12-01", { day: "numeric", month: "long" }),
  );
});

test("all statically declared server ApiError codes have localized code mappings", async () => {
  async function files(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    return (
      await Promise.all(
        entries.map(async (entry) => {
          const path = join(directory, entry.name);
          return entry.isDirectory()
            ? files(path)
            : path.endsWith(".ts")
              ? [path]
              : [];
        }),
      )
    ).flat();
  }
  function apiErrorCalls(source) {
    const calls = [];
    let from = 0;
    while ((from = source.indexOf("new ApiError(", from)) !== -1) {
      const start = from + "new ApiError(".length;
      let index = start;
      let depth = 1;
      let quote = null;
      let escaped = false;
      while (index < source.length && depth > 0) {
        const character = source[index];
        if (quote) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === quote) quote = null;
        } else if (["'", '"', "`"].includes(character)) quote = character;
        else if (character === "(") depth += 1;
        else if (character === ")") depth -= 1;
        index += 1;
      }
      calls.push(source.slice(start, index - 1));
      from = index;
    }
    return calls;
  }
  const declared = new Set([
    "invalid_request",
    "booking_conflict",
    "internal_error",
    "not_found",
  ]);
  for (const path of await files("server")) {
    const source = await readFile(path, "utf8");
    for (const call of apiErrorCalls(source)) {
      const codes = [
        ...call.matchAll(/,\s*["']([a-z][a-z0-9_]+)["']\s*,?\s*$/gm),
      ];
      if (codes.length) declared.add(codes.at(-1)[1]);
    }
  }
  assert.ok(
    declared.size >= 120,
    `expected to discover server ApiError codes, found ${declared.size}`,
  );
  for (const code of declared) {
    const key = messageKeyForErrorCode(code);
    assert.ok(API_ERROR_MESSAGES[code], `missing error code mapping: ${code}`);
    assert.ok(en[key] && es[key], `missing localized error copy for ${code}`);
  }
  for (const code of [
    "csrf_token_unavailable",
    "network_error",
    "invalid_server_response",
    "document_upload_failed",
    "image_upload_failed",
  ]) {
    assert.ok(
      API_ERROR_MESSAGES[code],
      `missing client transport error mapping: ${code}`,
    );
  }
});
