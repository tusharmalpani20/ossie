import { readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { SQL } from 'bun';

export const lanes = ['fast', 'integration', 'browser', 'system', 'all'] as const;
export type Lane = typeof lanes[number];

// These scenarios require operator-provisioned databases, proxies or mounts.
// Keep them discoverable without implicitly enabling destructive fault tests.
const systemFiles = new Set([
  'backup-restore-live.test.ts',
  'capture-capacity-mounted.test.ts',
  'database-outage-live.test.ts',
  'fresh-source-installation-live.test.ts',
  'https-proxy-live.test.ts',
  'mcp-http-live.test.ts',
  'media-capacity-mounted.test.ts',
  'relocated-source-installation-live.test.ts',
  'startup-postgres-live.test.ts',
]);

// These server files launch real Chromium for PDF preparation, despite not
// using the mounted-UI filename convention.
const browserFiles = new Set([
  'document-pdf-export.test.ts',
  'document-export-routes.test.ts',
  'document-export-current-sources.test.ts',
  'export-run.test.ts',
]);

export function testLane(file: string): Exclude<Lane, 'all'> {
  if (systemFiles.has(file.slice(file.lastIndexOf('/') + 1))) return 'system';
  if (file.startsWith('apps/portal/server/')) {
    return /-mounted\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || browserFiles.has(file.slice(file.lastIndexOf('/') + 1))
      ? 'browser' : 'integration';
  }
  return 'fast';
}

export async function testFiles(root = resolve(import.meta.dir, '..')): Promise<string[]> {
  const found: string[] = [];
  async function walk(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (['node_modules', '.git', 'dist'].includes(entry.name)) continue;
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) found.push(relative(root, path));
    }
  }
  for (const directory of ['apps', 'packages', 'scripts']) await walk(resolve(root, directory));
  return found.sort();
}

export function selectTests(files: string[], lane: Lane, filters: string[]) {
  return files.filter(file => (lane === 'all' || testLane(file) === lane)
    && (!filters.length || filters.some(filter => file.includes(filter))));
}

export function validateTestFlags(flags: string[]) {
  const values = new Set(['--timeout', '-t', '--test-name-pattern', '--rerun-each', '--retry',
    '--coverage-reporter', '--coverage-dir', '--reporter', '--reporter-outfile',
    '--max-concurrency', '--seed', '--parallel-delay', '--shard', '--timings',
    '--path-ignore-patterns', '--changed']);
  const optionalNumbers = new Set(['--bail', '--parallel']);
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index]!;
    // Bun unions positional paths with the explicit selection. Forwarding one
    // here would silently run tests outside the chosen lane, without preflight.
    if (!flag.startsWith('-') || flag === '--') throw Error('Put file filters before --, and Bun test flags after it.');
    if (optionalNumbers.has(flag) && /^\d+$/.test(flags[index + 1] ?? '')) index++;
    if (values.has(flag) && flags[index + 1] && !flags[index + 1]!.startsWith('-')) index++;
  }
}

/** Child tests must never inherit the running application's database target. */
export function testDatabaseEnvironment(source: Record<string,string|undefined>): Record<string,string|undefined> {
  let target: URL;
  try { target=new URL(source.OSSIE_TEST_DATABASE_URL ?? ''); }
  catch { throw Error('Set OSSIE_TEST_DATABASE_URL to a dedicated local ossie_e2e_ database.'); }
  if (!['postgres:','postgresql:'].includes(target.protocol)||target.hostname!=='127.0.0.1'
    || !/^\/ossie_e2e_[a-z0-9_]{1,53}$/.test(target.pathname)||target.search||target.hash
    || !Number.isInteger(Number(target.port||5432))||Number(target.port||5432)<1||Number(target.port||5432)>65535)
    throw Error('OSSIE_TEST_DATABASE_URL must name a dedicated loopback ossie_e2e_ database without query fields.');
  return {...source,DATABASE_URL:target.toString(),OSSIE_TEST_DATABASE_URL:target.toString()};
}

async function databasePreflight(env:Record<string,string|undefined>) {
  const db = new SQL({ url: env.DATABASE_URL!, max: 1, connectionTimeout: 3 });
  try {
    // Collaboration ownership is database-wide even when fixtures use schemas.
    // Refuse the conflicting run; never stop somebody else's dev process.
    const [row] = await db`SELECT EXISTS(SELECT 1 FROM pg_locks
      WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database())
        AND locktype='advisory' AND classid=0 AND objid=752063402 AND objsubid=1 AND granted) AS held`;
    if (row.held) throw Error('The database collaboration lock is held. Another test process owns this test database; use a different dedicated test database.');
  } finally { await db.close(); }
}

async function main() {
  const [requested = 'fast', ...args] = Bun.argv.slice(2);
  if (!lanes.includes(requested as Lane)) throw Error(`Choose a test lane: ${lanes.join(', ')}.`);
  const separator = args.indexOf('--');
  const selection = separator < 0 ? args : args.slice(0, separator);
  const flags = separator < 0 ? [] : args.slice(separator + 1);
  validateTestFlags(flags);
  const list = selection.includes('--list');
  const filters = selection.filter(value => value !== '--list');
  if (filters.some(value => value.startsWith('-'))) throw Error('Put Bun test flags after --; use file substrings before it.');
  const files = selectTests(await testFiles(), requested as Lane, filters);
  if (!files.length) throw Error(`No ${requested} test files match ${filters.join(', ') || 'this checkout'}.`);
  console.log(`${requested}: ${files.length} test files${filters.length ? ` matching ${filters.join(', ')}` : ''}`);
  if (list) { console.log(files.join('\n')); return; }
  // Independent installation/outage/backup fixtures validate their own targets.
  // Only the two capacity scenarios share the ordinary application database.
  const sharedCapacity = ['media-capacity-mounted.test.ts', 'capture-capacity-mounted.test.ts'];
  const needsDatabase = files.some(file => file.startsWith('apps/portal/server/')
    && (testLane(file) !== 'system' || sharedCapacity.some(name => file.endsWith(`/${name}`))));
  const env = needsDatabase ? testDatabaseEnvironment(Bun.env) : {...Bun.env};
  if(needsDatabase) await databasePreflight(env);
  // Ambient opt-ins must not silently make a routine integration run launch UI.
  env.OSSIE_BROWSER_ACCEPTANCE = ['browser', 'all', 'system'].includes(requested) ? '1' : '0';
  if (['integration', 'all'].includes(requested)) {
    env.OSSIE_BUILT_PORTAL_ACCEPTANCE = '1';
  }
  if (['browser', 'all'].includes(requested)) {
    env.OSSIE_EXPORT_SOURCE_ACCEPTANCE = '1';
  }
  const start = performance.now();
  const child = Bun.spawn([process.execPath, 'test', ...files.map(file => `./${file}`), ...flags], {
    cwd: resolve(import.meta.dir, '..'), env, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
  });
  const status = await child.exited;
  console.log(`${requested}: ${((performance.now() - start) / 1000).toFixed(2)}s, exit ${status}`);
  process.exitCode = status;
}

if (import.meta.main) {
  await main().catch(error => {
    console.error(error instanceof Error ? error.message : 'Test run failed.');
    process.exitCode = 1;
  });
}
