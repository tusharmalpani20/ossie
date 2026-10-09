import { describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createCollaboration } from './collaboration';

const enabled = Bun.env.OSSIE_DATABASE_DOWN_ACCEPTANCE === '1';
const entry = fileURLToPath(new URL('./index.ts', import.meta.url));
type Child = Bun.Subprocess<'ignore', 'pipe', 'pipe'>;
type Client = { cookie: string };
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

// This opt-in fixture owns a whole PostgreSQL cluster. It never reads DATABASE_URL,
// targets port5432, or controls any system database/service.
describe.skipIf(!enabled)('actual production database outage and lease recovery', () => {
  test('withholds readiness after ownership loss until a fresh process reacquires it', async () => {
    const root = await mkdtemp('/tmp/ossie-database-outage-117-');
    const evidence = await mkdtemp('/tmp/ossie-database-outage-evidence-117-');
    const data = join(root, 'cluster'), sockets = join(root, 'sockets');
    const adminPassword = randomBytes(32).toString('base64url'), appPassword = randomBytes(32).toString('base64url');
    const suffix = crypto.randomUUID().replaceAll('-', ''), database = `ossie_outage_117_${suffix}`, role = `ossie_app_${suffix}`;
    const secrets = [adminPassword, appPassword];
    const pools: SQL[] = [];
    const children: Child[] = [];
    const drains: Promise<string>[] = [];
    const origins: string[] = [];
    let pgStarted = false, initialized = false, origin = '', firstOrigin = '';
    let app: Child | undefined;
    let connection: ReturnType<typeof connect> | undefined;
    let directService: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    let port = 0, appUrl = '';
    const canonical = 'https://outage.example.invalid';
    function sanitized(value: string) { return secrets.reduce((text, secret) => text.replaceAll(secret, '[private]'), value); }
    async function command(args: string[], label: string) {
      const child = Bun.spawn(args, { cwd: root, env: { PATH: '/usr/bin', LANG: 'C' }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const timer = setTimeout(() => child.kill('SIGKILL'), 15_000);
      try {
        const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        if (code) { await writeFile(join(evidence, `${label}-failure.log`), sanitized(out + err)); throw Error(`Owned ${label} command failed; private diagnostics withheld.`); }
        return out;
      } finally { clearTimeout(timer); if (child.exitCode === null) child.kill('SIGKILL'); await child.exited; }
    }
    async function wait(check: () => boolean | Promise<boolean>, label: string, timeout = 8000) {
      const end = Date.now() + timeout;
      while (!await check()) { if (Date.now() > end) throw Error(`Timed out: ${label}`); await Bun.sleep(30); }
    }
    async function startPg() {
      // Even a startup-controller timeout must attempt to retire this exact root.
      pgStarted = true;
      await command(['/usr/bin/pg_ctl', '-D', data, '-l', join(root, 'postgres.log'), '-w', '-t', '10', 'start'], 'pg-start');
    }
    async function stopPg() {
      if (!initialized && !pgStarted) return;
      const status = () => Bun.spawn(['/usr/bin/pg_ctl', '-D', data, 'status'], {
        cwd: root, env: { PATH: '/usr/bin', LANG: 'C' }, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore',
      }).exited;
      // pg_ctl status targets only our exact directory, including after a start
      // controller failed. Never infer retirement solely from our local flag.
      const before = await status();
      if (before === 0) await command(['/usr/bin/pg_ctl', '-D', data, '-m', 'fast', '-w', '-t', '10', 'stop'], 'pg-stop');
      else if (before !== 3) throw Error('Owned PostgreSQL status could not prove retirement.');
      if (await status() !== 3) throw Error('Owned PostgreSQL remained live after stop.');
      pgStarted = false;
    }
    async function stopApp() {
      if (!app) return;
      if (app.exitCode === null) app.kill('SIGTERM');
      const timer = setTimeout(() => { if (app?.exitCode === null) app.kill('SIGKILL'); }, 2000);
      try { await app.exited; } finally { clearTimeout(timer); app = undefined; }
    }
    async function startApp() {
      app = Bun.spawn([process.execPath, entry], { cwd: root, env: { NODE_ENV: 'production', DATABASE_URL: appUrl,
        PUBLIC_BASE_URL: canonical, MEDIA_ROOT: join(root, 'media'), MEDIA_MAX_FILE_BYTES: '1048576', PORT: '0' },
        stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      children.push(app); drains.push(new Response(app.stderr).text());
      const reader = app.stdout.getReader(); let output = '';
      const owned = app, timer = setTimeout(() => owned.kill('SIGKILL'), 20_000);
      try {
        for (;;) {
          const chunk = await reader.read(); if (chunk.done) throw Error('Production outage entry exited before listening.');
          output += new TextDecoder().decode(chunk.value);
          const match = output.match(/Ossie Bun server listening on http:\/\/127\.0\.0\.1:(\d+)/);
          if (match) { origin = `http://127.0.0.1:${match[1]}`; origins.push(origin); break; }
        }
      } finally { clearTimeout(timer); reader.releaseLock(); }
      drains.push((async () => {
        const remainder = owned.stdout.getReader(); let text = '';
        try { for (;;) { const chunk = await remainder.read(); if (chunk.done) return text; text += new TextDecoder().decode(chunk.value); } }
        finally { remainder.releaseLock(); }
      })());
    }
    async function http(path: string, client: Client = { cookie: '' }, body?: object) {
      const response = await fetch(origin + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(5000),
        headers: { cookie: client.cookie, ...(body ? { origin: canonical, 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      const cookie = response.headers.get('set-cookie'); if (cookie) client.cookie = cookie.split(';')[0]!;
      return { status: response.status, data: await response.json() };
    }
    function connect(client: Client, id: string) {
      let closed = false;
      const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
      class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: canonical } }); this.addEventListener('close', () => { closed = true; }); } }
      const socket = new HocuspocusProviderWebsocket({ url: origin.replace('http:', 'ws:') + `/api/collaboration/${id}/1`,
        WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
      const doc = new Y.Doc({ gc: false });
      const provider = new HocuspocusProvider({ websocketProvider: socket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false });
      provider.attach();
      return { doc, provider, get closed() { return closed; }, async ready() { await wait(() => provider.isSynced && !provider.hasUnsyncedChanges, 'real provider sync'); },
        close() { provider.destroy(); socket.destroy(); doc.destroy(); } };
    }
    async function retained(db: SQL) {
      const tables = ['users', 'sessions', 'organizations', 'organization_memberships', 'projects', 'contents', 'content_drafts', 'content_history', 'audit_events'];
      const result: Record<string, string> = {};
      for (const table of tables) {
        const rows = await db.unsafe(`SELECT to_jsonb(t)::text AS row FROM ${table} t ORDER BY to_jsonb(t)::text`);
        result[table] = hash(JSON.stringify(rows));
      }
      return result;
    }
    try {
      expect((await stat(root)).mode & 0o777).toBe(0o700);
      await mkdir(sockets, { mode: 0o700 });
      const passwordFile = join(root, 'bootstrap-password'); await writeFile(passwordFile, adminPassword + '\n', { mode: 0o600 });
      expect((await stat(passwordFile)).mode & 0o777).toBe(0o600);
      expect((await stat(sockets)).mode & 0o777).toBe(0o700);
      await command(['/usr/bin/initdb', '-D', data, '-U', 'ossie_bootstrap', '--pwfile', passwordFile,
        '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', '--encoding=UTF8', '--no-locale'], 'initdb');
      initialized = true;
      const reserved = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('owned reservation') });
      port = reserved.port!; reserved.stop(true); if (port === 5432) throw Error('Private outage cluster must not use the shared database port.');
      await writeFile(join(data, 'postgresql.conf'), (await readFile(join(data, 'postgresql.conf'), 'utf8')) +
        `\nlisten_addresses='127.0.0.1'\nport=${port}\nunix_socket_directories='${sockets}'\nunix_socket_permissions=0700\nmax_connections=24\nshared_buffers='16MB'\n`);
      await startPg();
      const adminUrl = `postgres://ossie_bootstrap:${adminPassword}@127.0.0.1:${port}/postgres`;
      const admin = new SQL({ url: adminUrl, max: 1 }); pools.push(admin);
      // Generated identifiers and base64url passwords are strictly bounded,
      // avoiding credential-bearing shell arguments or external operator files.
      await admin.unsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${appPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
      await admin.unsafe(`CREATE DATABASE ${database} OWNER ${role} TEMPLATE template0 ENCODING 'UTF8'`);
      const bootstrap = new SQL({ url: adminUrl.replace('/postgres', `/${database}`), max: 1 }); pools.push(bootstrap);
      await bootstrap`CREATE EXTENSION ulid`;
      await bootstrap.close(); await admin.close();
      appUrl = `postgres://${role}:${appPassword}@127.0.0.1:${port}/${database}`;
      const db = new SQL({ url: appUrl, max: 1 }); pools.push(db);
      expect((await db`SELECT current_database() AS name,current_user AS actor`)[0]).toMatchObject({ name: database, actor: role });
      expect((await db`SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user`)[0]).toMatchObject({
        rolsuper: false, rolcreatedb: false, rolcreaterole: false,
      });
      await startApp(); firstOrigin = origin;
      expect(await http('/api/health')).toEqual({ status: 200, data: { status: 'ok' } });
      expect(await http('/api/ready')).toEqual({ status: 200, data: { status: 'ready' } });
      const migrations = (await readdir(new URL('./migrations/', import.meta.url))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
      expect(migrations.length).toBeGreaterThan(0);
      expect((await db`SELECT name FROM schema_migrations ORDER BY name`).map((row: { name: string }) => row.name)).toEqual(migrations);
      // A second actual entry can serve liveness but cannot own this cluster's
      // existing collaboration lease. Stop only that follower, keeping owner.
      const firstApp = app, ownerOrigin = origin;
      try {
        await startApp();
        expect(await http('/api/health')).toEqual({ status: 200, data: { status: 'ok' } });
        expect(await http('/api/ready')).toEqual({ status: 503, data: { status: 'collaboration_unavailable' } });
      } finally {
        try { await stopApp(); } finally { app = firstApp; origin = ownerOrigin; }
      }
      expect(await http('/api/ready')).toEqual({ status: 200, data: { status: 'ready' } });
      const owner = { cookie: '' };
      const signup = await http('/api/auth/signup', owner, { name: 'Outage author', email: 'outage117@example.test', password: 'synthetic-password-123', confirmation: 'synthetic-password-123' }); expect(signup.status).toBe(201);
      const organization = await http('/api/organizations', owner, { name: 'Outage workspace', slug: 'outage-workspace' }); expect(organization.status).toBe(201);
      const project = await http(`/api/organizations/${organization.data.activeOrganizationId}/projects`, owner, { name: 'Outage project', slug: 'outage-project' }); expect(project.status).toBe(201);
      const created = await http(`/api/projects/${project.data.project.id}/contents`, owner,
        { operationId: crypto.randomUUID(), kind: 'document', title: 'Retained outage document', summary: 'Actual PostgreSQL failure recovery' }); expect(created.status).toBe(201);
      const id = created.data.content.id as string;
      connection = connect(owner, id); await connection.ready();
      const title = connection.doc.getMap('draft').get('title') as Y.Text;
      title.insert(title.length, ' — saved before outage');
      await wait(async () => Number((await db`SELECT revision FROM content_drafts WHERE content_id=${id}`)[0].revision) === 2, 'initial real edit saved');
      await connection.ready();
      const before = await retained(db);
      await db.close();
      await stopPg();
      expect(await http('/api/health')).toEqual({ status: 200, data: { status: 'ok' } });
      const started = Date.now();
      const failures = await Promise.all(Array.from({ length: 4 }, () => http('/api/ready')));
      expect(Date.now() - started).toBeLessThan(4000);
      for (const result of failures) expect(result).toEqual({ status: 503, data: { status: 'database_unavailable' } });
      const unavailable = await http('/api/session', owner); expect(unavailable.status).toBe(503);
      expect(unavailable.data).toEqual({ error: 'Ossie could not complete this request. Try again.' });
      // Force the live owner to observe its lost pinned backend now, rather than
      // inferring ownership loss from a stopped database or stale status file.
      title.insert(title.length, ' — unconfirmed outage edit');
      await wait(() => connection!.closed, 'live collaboration closes after database loss');
      connection.close(); connection = undefined;
      await startPg();
      const recovered = new SQL({ url: appUrl, max: 1 }); pools.push(recovered);
      expect(await retained(recovered)).toEqual(before);
      expect((await http('/api/session', owner)).status).toBe(200);
      const sameProcess = await http('/api/ready');
      await writeFile(join(evidence, 'recovered-readiness.json'), JSON.stringify(sameProcess, null, 2));
      expect(sameProcess).toEqual({ status: 503, data: { status: 'collaboration_unavailable' } });
      await stopApp();
      // The max1 pool is idle here; this direct service owns its sole reserved
      // backend only until close. Do not run ordinary pool queries concurrently.
      directService = await createCollaboration(recovered, canonical, { storageRoot: join(root, 'media'), maxFileBytes: 1048576 });
      await expect(directService.checkReadiness(new AbortController().signal)).resolves.toBeUndefined();
      await directService.close();
      await expect(directService.checkReadiness(new AbortController().signal)).rejects.toThrow('Draft collaboration is temporarily unavailable.');
      directService = undefined;
      await startApp();
      expect(await http('/api/ready')).toEqual({ status: 200, data: { status: 'ready' } });
      expect(await retained(recovered)).toEqual(before);
      connection = connect(owner, id); await connection.ready();
      const restored = decodeDraft(Y.encodeStateAsUpdate(connection.doc));
      expect(restored.title).toBe('Retained outage document — saved before outage');
      const restoredTitle = connection.doc.getMap('draft').get('title') as Y.Text;
      restoredTitle.insert(restoredTitle.length, ' — saved after service restart');
      await wait(async () => Number((await recovered`SELECT revision FROM content_drafts WHERE content_id=${id}`)[0].revision) === 3, 'fresh owner real edit saved');
      await connection.ready();
      const row = (await recovered`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${id}`)[0];
      expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);
      expect(row.projection.title).toBe('Retained outage document — saved before outage — saved after service restart');
      expect((await recovered`SELECT revision FROM content_history WHERE content_id=${id} ORDER BY revision`).map((row: { revision: number }) => row.revision)).toEqual([1, 2, 3]);
      await writeFile(join(evidence, 'result.json'), JSON.stringify({ database, postgresPort: port, migrations: migrations.length,
        sameProcessReadiness: sameProcess, recoveredAfterBunRestart: true, noFailedEditPersisted: true }, null, 2));
    } catch (error) {
      // SQL errors can carry credential-bearing query properties. Retain the
      // assertion/error message without exposing a raw database error object.
      const message = sanitized(error instanceof Error ? error.message : 'Owned outage acceptance failed.');
      await writeFile(join(evidence, 'failure.txt'), message);
      throw Error(message);
    } finally {
      let retired = false;
      try {
        connection?.close();
        await directService?.close();
        const closed = await Promise.allSettled([stopApp(), ...pools.map(pool => pool.close())]);
        await stopPg();
        await Promise.all(children.map(child => child.exited));
        const diagnostics = await Promise.all(drains);
        await writeFile(join(evidence, 'child-diagnostics.log'), sanitized(diagnostics.join('\n')));
        for (const url of origins) expect(await fetch(url + '/api/health', { signal: AbortSignal.timeout(500) }).then(() => true, () => false)).toBe(false);
        const probe = port ? Bun.connect({ hostname: '127.0.0.1', port, socket: { data() {}, open(socket) { socket.end(); }, error() {} } }).then(() => true, () => false) : Promise.resolve(false);
        expect(await probe).toBe(false);
        if (closed.some(result => result.status === 'rejected')) throw Error('An owned application resource did not close cleanly.');
        retired = true;
      } finally {
        // Preserve the private root if stop could not prove cluster retirement.
        if (retired) await rm(root, { recursive: true, force: true });
        console.info('Database outage cleanup', JSON.stringify({ root, evidence, database, postgresPort: port, retired, origins }));
      }
    }
  }, 90_000);
});
