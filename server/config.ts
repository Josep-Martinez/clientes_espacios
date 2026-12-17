import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const localServerEnvironmentKeys = new Set([
  "DATABASE_URL",
  "NODE_ENV",
  "API_HOST",
  "API_PORT",
  "BUQFIT_DEV_PROFILES",
  "BUQFIT_PAYMENT_MODE",
  "SESSION_TTL_HOURS",
  "APP_ORIGINS",
]);

function removeAdministrativeEnvironment(environment: NodeJS.ProcessEnv): void {
  for (const key of [
    "DATABASE_ADMIN_URL",
    "POSTGRES_PASSWORD",
    "BUQFIT_RUNTIME_PASSWORD",
  ]) {
    delete environment[key];
  }
}

function parseEnvironmentValue(rawValue: string): string {
  const quote = rawValue[0];
  if (quote === "'" || quote === '"') {
    let closingQuote = -1;
    for (let index = 1; index < rawValue.length; index += 1) {
      if (rawValue[index] !== quote) continue;
      let backslashes = 0;
      for (let previous = index - 1; previous >= 0; previous -= 1) {
        if (rawValue[previous] !== "\\") break;
        backslashes += 1;
      }
      if (backslashes % 2 === 0) {
        closingQuote = index;
        break;
      }
    }
    if (closingQuote === rawValue.length - 1) {
      return rawValue.slice(1, closingQuote);
    }
    if (
      closingQuote !== -1 &&
      rawValue
        .slice(closingQuote + 1)
        .trimStart()
        .startsWith("#")
    ) {
      return rawValue.slice(1, closingQuote);
    }
    if (closingQuote !== -1) return rawValue;
  }

  const commentIndex = rawValue.indexOf("#");
  return commentIndex === -1
    ? rawValue
    : rawValue.slice(0, commentIndex).trimEnd();
}

export function applyLocalEnvironment(
  contents: string,
  environment: NodeJS.ProcessEnv,
): void {
  removeAdministrativeEnvironment(environment);
  const fileEnvironment = Object.fromEntries(
    contents.split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!match) return [];
      const [, key, rawValue] = match;
      const value = parseEnvironmentValue(rawValue);
      return [[key, value] as const];
    }),
  );
  const effectiveNodeEnv =
    environment.NODE_ENV ?? fileEnvironment.NODE_ENV ?? "development";

  for (const [key, value] of Object.entries(fileEnvironment)) {
    if (!localServerEnvironmentKeys.has(key)) continue;
    if (key === "DATABASE_URL") {
      if (effectiveNodeEnv !== "production") {
        environment[key] = value;
      }
      continue;
    }
    if (environment[key] === undefined) {
      environment[key] = value;
    }
  }
}

function loadLocalEnvironment(): void {
  removeAdministrativeEnvironment(process.env);
  try {
    const contents = readFileSync(
      resolve(process.cwd(), ".env.docker.local"),
      "utf8",
    );
    applyLocalEnvironment(contents, process.env);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function assertDevelopmentDatabaseUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Development DATABASE_URL must be a valid PostgreSQL URL.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "::1"].includes(hostname) ||
    url.username !== "buqfit_runtime" ||
    url.pathname !== "/buqfit" ||
    url.search
  ) {
    throw new Error(
      "Development DATABASE_URL must use the local BuqFit runtime connection without query parameters.",
    );
  }
}

export interface ServerConfig {
  nodeEnv: string;
  host: string;
  port: number;
  databaseUrl: string;
  devProfiles: boolean;
  paymentMode: "fake" | "disabled";
  sessionTtlHours: number;
  appOrigins: string[];
}

export function readServerConfig(): ServerConfig {
  loadLocalEnvironment();
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const devProfiles = process.env.BUQFIT_DEV_PROFILES === "true";
  const paymentMode =
    process.env.BUQFIT_PAYMENT_MODE ??
    (nodeEnv === "production" ? "disabled" : "fake");
  if (!["fake", "disabled"].includes(paymentMode)) {
    throw new Error(
      "Stripe is not installed in this phase. BUQFIT_PAYMENT_MODE must be fake or disabled.",
    );
  }
  if (nodeEnv === "production" && (devProfiles || paymentMode === "fake")) {
    throw new Error(
      "Production cannot start with demo profiles or fake payments enabled.",
    );
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl)
    throw new Error(
      "DATABASE_URL is missing. Run `pnpm db:start` to prepare local PostgreSQL.",
    );
  if (nodeEnv !== "production") assertDevelopmentDatabaseUrl(databaseUrl);
  const port = Number(process.env.API_PORT ?? 3001);
  const host = process.env.API_HOST ?? "127.0.0.1";
  if (
    !["127.0.0.1", "localhost", "::1"].includes(host.replace(/^\[|\]$/g, ""))
  ) {
    throw new Error("This local phase only binds the API to loopback.");
  }
  const sessionTtlHours = Number(process.env.SESSION_TTL_HOURS ?? 168);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("API_PORT is invalid.");
  if (
    !Number.isInteger(sessionTtlHours) ||
    sessionTtlHours < 1 ||
    sessionTtlHours > 720
  ) {
    throw new Error("SESSION_TTL_HOURS must be between 1 and 720.");
  }
  return {
    nodeEnv,
    host,
    port,
    databaseUrl,
    devProfiles,
    paymentMode: paymentMode as ServerConfig["paymentMode"],
    sessionTtlHours,
    appOrigins: (
      process.env.APP_ORIGINS ?? "http://127.0.0.1:5173,http://localhost:5173"
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}
