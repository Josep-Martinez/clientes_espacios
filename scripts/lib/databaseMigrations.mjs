import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { withDatabaseLifecycleLock } from "./databaseLocks.mjs";

const migrationsDirectory = resolve(process.cwd(), "db/migrations");
const migrationTable = "public.buqfit_schema_migrations";

export async function applyMigrations(client) {
  await withDatabaseLifecycleLock(client, async () => {
    await client.query(`CREATE TABLE IF NOT EXISTS ${migrationTable} (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const names = (await readdir(migrationsDirectory))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const name of names) {
      const sql = await readFile(resolve(migrationsDirectory, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const { rows } = await client.query(
        `SELECT checksum FROM ${migrationTable} WHERE name=$1`,
        [name],
      );
      if (rows[0]) {
        if (rows[0].checksum !== checksum) {
          throw new Error(`La migración ya aplicada ${name} fue modificada.`);
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO ${migrationTable}(name,checksum) VALUES($1,$2)`,
          [name, checksum],
        );
        await client.query("COMMIT");
        process.stdout.write(`Migración aplicada: ${name}\n`);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    }
  });
}
