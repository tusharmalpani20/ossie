import type { SQL } from "bun";
import { readdir } from "node:fs/promises";

/** Apply MCP schema only for an explicitly activated MCP service. */
export async function migrateMcp(db: SQL) {
  const directory = new URL("./migrations/", import.meta.url);
  const migrations = (await readdir(directory)).filter(name => /^\d{3}-[a-z0-9-]+\.sql$/.test(name)).sort();
  await db.begin(async tx => {
    // Collaboration holds 752063402 for the life of the server.
    await tx`SELECT pg_advisory_xact_lock(752063403)`;
    await tx`CREATE TABLE IF NOT EXISTS mcp_schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )`;
    for (const name of migrations) {
      const result = await tx`SELECT name FROM mcp_schema_migrations WHERE name=${name}`;
      if (result.length) continue;
      await tx.unsafe(await Bun.file(new URL(name, directory)).text());
      await tx`INSERT INTO mcp_schema_migrations(name) VALUES (${name})`;
    }
  });
}
