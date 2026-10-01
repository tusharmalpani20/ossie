import { SQL } from "bun";

export function connectDatabase(url = Bun.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is required.");
  return new SQL(url);
}

export async function migrate(db: SQL) {
  // Serialize startup migrations across server processes and commit the schema atomically.
  await db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(752063401)`;
    await tx.unsafe(await Bun.file(new URL("./migrations/001-entry.sql", import.meta.url)).text());
  });
}
