import { SQL } from "bun";
import { readdir } from "node:fs/promises";

export function connectDatabase(url = Bun.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is required.");
  return new SQL(url);
}

export async function migrate(db: SQL) {
  await db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(752063401)`;
    await tx`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    const directory = new URL("./migrations/", import.meta.url);
    const files = (await readdir(directory)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
    for (const name of files) {
      const applied = await tx`SELECT name FROM schema_migrations WHERE name=${name}`;
      if (applied.length) continue;
      // Baseline 001 is idempotent for deployments started before migration tracking.
      await tx.unsafe(await Bun.file(new URL(name, directory)).text());
      await tx`INSERT INTO schema_migrations(name) VALUES (${name})`;
    }
  });
}
