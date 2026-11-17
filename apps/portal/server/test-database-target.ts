/** Fixture databases are separate from application data, with PostgreSQL's 63-byte name limit. */
export function isDedicatedTestDatabasePath(pathname: string): boolean {
  return /^\/ossie_e2e_[a-z0-9_]{1,53}$/.test(pathname);
}

/** A nondefault fixture port must come from the explicit isolated-database configuration. */
export function isDedicatedTestDatabasePort(port: string, configured = Bun.env.OSSIE_TEST_DATABASE_URL): boolean {
  const selected = port || '5432';
  if (!/^\d+$/.test(selected) || Number(selected) < 1 || Number(selected) > 65535) return false;
  if (!configured) return selected === '5432';
  let target: URL;
  try { target = new URL(configured); } catch { return false; }
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1'
    || !isDedicatedTestDatabasePath(target.pathname) || target.search || target.hash) return false;
  const expected = target.port || '5432';
  return /^\d+$/.test(expected) && Number(expected) >= 1 && Number(expected) <= 65535 && selected === expected;
}
