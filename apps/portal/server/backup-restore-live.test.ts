import { describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { migrate } from './database';
import { verifyMediaStorage } from './media-storage';

const sourceUrl = Bun.env.OSSIE_BACKUP_TEST_SOURCE_DATABASE_URL;
const restoreUrl = Bun.env.OSSIE_BACKUP_TEST_RESTORE_DATABASE_URL;
const publicOrigin = 'https://backup.example.invalid';
const digest = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
type Client = { cookie: string };
type Runtime = Awaited<ReturnType<typeof runtime>>;

function target(value: string, kind: 'source' | 'restore') {
  let url: URL;
  try { url = new URL(value); } catch { throw Error('Require exact dedicated local backup acceptance databases.'); }
  if (!new RegExp(`^/ossie_backup_089_${kind}_[a-f0-9]{32}$`).test(url.pathname)
    || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !['postgres:', 'postgresql:'].includes(url.protocol) || url.search)
    throw Error('Require exact dedicated local backup acceptance databases.');
  return url;
}
async function empty(db: SQL, name: string) {
  expect((await db`SELECT current_database() AS name`)[0].name).toBe(name);
  if ((await db`SELECT tablename FROM pg_tables WHERE schemaname='public'`).length)
    throw Error('Require an empty operator-provisioned backup acceptance database.');
  expect((await db`SELECT extname FROM pg_extension WHERE extname='ulid'`).length).toBe(1);
}
async function runtime(url: string, root: string) {
  const db = new SQL({ url, max: 4 });
  const storage = { storageRoot: root, maxFileBytes: 1048576 };
  let service: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    service = await createCollaboration(db, publicOrigin, storage);
    const api = createApi(db, publicOrigin, storage, service);
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
      fetch(request, listener) { return request.headers.get('upgrade')
        ? service!.adapter.handleUpgrade(request, listener) : api(request); } });
    return { db, storage, origin: server.url.origin,
      async close() { try { await service!.close(); } finally { server!.stop(true); await db.close(); } } };
  } catch { try { await service?.close(); } finally { server?.stop(true); await db.close(); } throw Error('Owned backup runtime could not start.'); }
}
async function request(r: Runtime, path: string, client: Client = { cookie: '' }, body?: object) {
  const response = await fetch(r.origin + path, { signal: AbortSignal.timeout(8000), method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { origin: publicOrigin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const cookie = response.headers.get('set-cookie'); if (cookie) client.cookie = cookie.split(';')[0]!;
  return { status: response.status, data: await response.json() };
}
async function extension(r: Runtime, path: string, credential: string, body?: object) {
  const response = await fetch(r.origin + '/api/extension' + path, { signal: AbortSignal.timeout(8000), method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${credential}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function signin(r: Runtime, client: Client, instanceId: string) {
  const credential = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
  expect((await request(r, '/api/extension/authorizations', client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: digest(credential) })).status).toBe(201);
  const exchanged = await extension(r, '/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential });
  expect(exchanged.status).toBe(201);
  return { credential, sessionId: exchanged.data.session.id as string };
}
async function wait(check: () => boolean | Promise<boolean>) {
  const end = Date.now() + 6000;
  while (!await check()) { if (Date.now() > end) throw Error('Owned backup acceptance deadline exceeded.'); await Bun.sleep(20); }
}
async function edit(r: Runtime, client: Client, contentId: string) {
  const Socket = WebSocket as unknown as new(url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: publicOrigin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: r.origin.replace('http:', 'ws:') + `/api/collaboration/${contentId}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc({ gc: false }), provider = new HocuspocusProvider({ websocketProvider: websocket,
    name: `draft:${contentId}:1`, document: doc, token: '', flushDelay: false });
  provider.attach();
  try {
    await wait(() => provider.isSynced && !provider.hasUnsyncedChanges);
    const title = doc.getMap('draft').get('title') as Y.Text;
    title.insert(title.length, ' — later saved Draft');
    await wait(async () => Number((await r.db`SELECT revision FROM contents WHERE id=${contentId}`)[0].revision) === 2);
    await wait(() => !provider.hasUnsyncedChanges);
    return decodeDraft(Y.encodeStateAsUpdate(doc));
  } finally { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); }
}
async function seeded(r: Runtime, kind: 'document' | 'demo', instanceId: string) {
  const label = `backup-${kind}`, client = { cookie: '' };
  const signup = await request(r, '/api/auth/signup', client, { name: label, email: `${label}@example.test`, password: 'synthetic-password-123', confirmation: 'synthetic-password-123' });
  expect(signup.status).toBe(201); const userId = signup.data.user.id as string;
  const organization = await request(r, '/api/organizations', client, { name: label, slug: label }); expect(organization.status).toBe(201);
  const organizationId = organization.data.activeOrganizationId as string;
  const project = await request(r, `/api/organizations/${organizationId}/projects`, client, { name: label, slug: label, operationId: crypto.randomUUID() });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const auth = await signin(r, client, instanceId);
  const start = await extension(r, `/projects/${projectId}/capture-sessions`, auth.credential, { operationId: crypto.randomUUID(), kind });
  expect(start.status).toBe(201); const sessionId = start.data.captureSession.id as string;
  const bytes = await sharp({ create: { width: 16, height: 12, channels: 4, background: kind === 'document' ? 'purple' : 'blue' } }).png().toBuffer();
  const form = new FormData(); form.set('screenshot', new File([new Uint8Array(bytes)], 'synthetic.png', { type: 'image/png' }));
  form.set('metadata', JSON.stringify({ instruction: 'Finish this flow', pageTitle: 'Synthetic workspace', sourceUrl: 'https://example.test/private',
    viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
  const uploadedResponse = await fetch(`${r.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,
    { method: 'POST', headers: { authorization: `Bearer ${auth.credential}` }, body: form, signal: AbortSignal.timeout(8000) });
  expect(uploadedResponse.status).toBe(201); const uploaded = await uploadedResponse.json();
  let selectedAssetId = uploaded.asset.id as string;
  const redactionOperationId = kind === 'document' ? crypto.randomUUID() : undefined;
  if (redactionOperationId) {
    const copy = await extension(r, `/capture-sessions/${sessionId}/redactions/${redactionOperationId}`, auth.credential,
      { actionId: uploaded.action.id, sourceAssetId: uploaded.asset.id, region: { x: .25, y: .25, width: .5, height: .5 }, confirmation: true });
    expect(copy.status).toBe(201); selectedAssetId = copy.data.operation.assetId;
  }
  const finished = await extension(r, `/capture-sessions/${sessionId}/finish`, auth.credential, { operationId: crypto.randomUUID(), revision: 2,
    destination: { type: 'new', kind }, title: label, summary: 'Retained backup source', actions: [{ actionId: uploaded.action.id,
      instruction: 'Finish this flow', altText: 'A synthetic workspace', ...(redactionOperationId ? { redactionOperationId } : {}) }] });
  expect(finished.status).toBe(201); const contentId = finished.data.content.id as string;
  const detail = await request(r, `/api/contents/${contentId}`, client); expect(detail.status).toBe(200); const publishedDraft = detail.data.draft;
  const published = await request(r, `/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, client,
    { generation: 1, revision: 1, draftDigest: digest(JSON.stringify(publishedDraft)) });
  expect(published.status).toBe(200); const publicationId = published.data.operation.publication.id as string;
  async function link(slug: string, expiresAt: string | null = null) {
    const result = await request(r, `/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, client,
      { publicationId, name: slug, slug, expiresAt }); expect(result.status).toBe(200); return result.data.operation.link;
  }
  const active = await link('active'), revoked = await link('revoked'), expired = await link('expired', new Date(Date.now() + 2000).toISOString());
  expect((await request(r, `/api/contents/${contentId}/link-revoke-operations/${crypto.randomUUID()}`, client,
    { linkId: revoked.id, revision: revoked.revision })).status).toBe(200);
  const path = `/api/public/links/${label}/${label}/active`, analyticsPath = kind === 'document' ? path.replace('/links/', '/documents/') : path;
  const visitKey = randomBytes(32).toString('hex');
  async function ingest(body: object) {
    const response = await fetch(r.origin + analyticsPath + '/analytics', { method: 'POST', headers: { origin: publicOrigin,
      'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'user-agent': 'Ossie synthetic restore test' }, body: JSON.stringify(body) });
    expect(response.status).toBe(204);
  }
  await ingest({ kind: 'view', visitKey });
  if (kind === 'document') await ingest({ kind: 'reached', visitKey, stepId: publishedDraft.sections[0].blocks[0].id });
  else { const screen = publishedDraft.chapters[0].screens[0]; await ingest({ kind: 'reached', visitKey, screenId: screen.id }); await ingest({ kind: 'finish', visitKey, screenId: screen.id, guideId: screen.overlays[0].id }); }
  const savedDraft = await edit(r, client, contentId);
  await wait(() => Date.parse(expired.expiresAt) <= Date.now());
  const day = new Date().toISOString().slice(0, 10), metricsPath = `/api/contents/${contentId}/links/${active.id}/analytics?from=${day}&to=${day}`;
  const metrics = await request(r, metricsPath, client); expect(metrics.status).toBe(200); expect(metrics.data.views).toBe(1);
  const history = await r.db`SELECT h.id::text,h.encoded_state,h.projection,a.id::text AS audit FROM content_history h
    JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${contentId} ORDER BY h.revision`;
  expect(history.length).toBe(2); for (const row of history) expect(decodeDraft(row.encoded_state)).toEqual(row.projection);
  return { kind, label, client, userId, projectId, contentId, publicationId, publishedDraft, savedDraft,
    auth, selectedAssetId, originalAssetId: uploaded.asset.id as string, path, metricsPath, metrics: metrics.data, history };
}
async function snapshot(db: SQL) {
  const tables = await db`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  const values: Record<string, { count: number; hash: string }> = {};
  for (const { tablename } of tables) {
    if (!/^[a-z][a-z0-9_]+$/.test(tablename)) throw Error('Unexpected owned backup table name.');
    const rows = await db.unsafe(`SELECT to_jsonb(t)::text AS value FROM ${tablename} t ORDER BY to_jsonb(t)::text`);
    values[tablename] = { count: rows.length, hash: digest(JSON.stringify(rows.map((row: { value: string }) => row.value))) };
  }
  return values;
}
async function media(root: string) {
  const values: Record<string, { size: number; hash: string }> = {};
  for (const key of (await readdir(root)).sort()) {
    if (!/^[a-f0-9]{48}$/.test(key)) throw Error('Unexpected owned media key.');
    const file = await open(join(root, key), constants.O_RDONLY | constants.O_NOFOLLOW);
    try { const info = await file.stat(); if (!info.isFile() || info.size > 1048576) throw Error('Invalid owned media file.');
      expect(info.mode & 0o777).toBe(0o600); values[key] = { size: info.size, hash: digest(await file.readFile()) };
    } finally { await file.close(); }
  }
  return values;
}
async function command(url: URL, args: string[]) {
  const env = { PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) };
  const child = Bun.spawn(args, { env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const out = new Response(child.stdout).text(), err = new Response(child.stderr).text();
  let expired = false; const timer = setTimeout(() => { expired = true; child.kill('SIGKILL'); }, 15000);
  try { const code = await child.exited; await err; if (code !== 0 || expired) throw Error('Owned database archive command failed; private diagnostics withheld.'); return await out; }
  finally { clearTimeout(timer); if (child.exitCode === null) child.kill('SIGKILL'); await child.exited; await Promise.all([out, err]); }
}
async function noBackends(url: string) {
  const db = new SQL({ url, max: 1 });
  try { await wait(async () => Number((await db`SELECT count(*) AS total FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`)[0].total) === 0); }
  finally { await db.close(); }
}

describe.skipIf(!sourceUrl || !restoreUrl)('offline synthetic database and media restore', () => {
  test('restores both kinds, tenant isolation, retained history/media/public copies/analytics and server extension identity', async () => {
    const source = target(sourceUrl!, 'source'), restored = target(restoreUrl!, 'restore');
    if (source.pathname === restored.pathname) throw Error('Require two distinct owned backup databases.');
    const root = await mkdtemp('/tmp/ossie-backup-restore-089-'), sourceRoot = join(root, 'source'), restoredRoot = join(root, 'restored');
    let sourceRuntime: Runtime | undefined, restoredRuntime: Runtime | undefined;
    let sourceDb: SQL | undefined = new SQL({ url: sourceUrl!, max: 1 }), restoredDb: SQL | undefined = new SQL({ url: restoreUrl!, max: 1 });
    try {
      await empty(sourceDb, source.pathname.slice(1)); await empty(restoredDb, restored.pathname.slice(1));
      await migrate(sourceDb); await verifyMediaStorage(sourceDb, { storageRoot: sourceRoot, maxFileBytes: 1048576 });
      await sourceDb.close(); sourceDb = undefined; await restoredDb.close(); restoredDb = undefined;
      sourceRuntime = await runtime(sourceUrl!, sourceRoot);
      const discovery = await request(sourceRuntime, '/.well-known/ossie'); expect(discovery.status).toBe(200);
      const instanceId = discovery.data.instance.id as string;
      const subjects = [await seeded(sourceRuntime, 'document', instanceId), await seeded(sourceRuntime, 'demo', instanceId)];
      const sourceOrigin = sourceRuntime.origin;
      await sourceRuntime.close(); sourceRuntime = undefined;
      expect(await fetch(sourceOrigin + '/.well-known/ossie', { signal: AbortSignal.timeout(500) }).then(() => true, () => false)).toBe(false);
      await noBackends(sourceUrl!);
      // Baseline is taken only after every source service/provider has stopped.
      sourceDb = new SQL({ url: sourceUrl!, max: 1 }); const before = await snapshot(sourceDb); await sourceDb.close(); sourceDb = undefined;
      const sourceFiles = await media(sourceRoot); expect(Object.keys(sourceFiles).length).toBe(6);
      const archive = join(root, 'snapshot.dump'); const reserved = await open(archive, 'wx', 0o600); await reserved.close();
      await command(source, ['pg_dump', '--format=custom', '--exclude-extension=ulid', '--file=' + archive]);
      const archiveInfo = await lstat(archive); expect(archiveInfo.isFile()).toBe(true); expect(archiveInfo.mode & 0o777).toBe(0o600); expect(archiveInfo.size).toBeGreaterThan(0);
      const listing = await command(source, ['pg_restore', '--list', archive]);
      for (const table of ['deployment_identity', 'content_history', 'document_publications', 'demo_publications', 'media_references', 'document_link_events', 'demo_link_events']) expect(listing).toContain(table);
      await command(restored, ['pg_restore', '--dbname=' + restored.pathname.slice(1), '--no-owner', '--no-acl', '--no-comments', '--single-transaction', '--exit-on-error', archive]);
      await mkdir(restoredRoot, { mode: 0o700 });
      for (const key of Object.keys(sourceFiles)) {
        const input = await open(join(sourceRoot, key), constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          const output = await open(join(restoredRoot, key), 'wx', 0o600);
          try { await output.writeFile(await input.readFile()); await output.sync(); } finally { await output.close(); }
        } finally { await input.close(); }
      }
      expect(await media(restoredRoot)).toEqual(sourceFiles);
      restoredDb = new SQL({ url: restoreUrl!, max: 1 }); expect(await snapshot(restoredDb)).toEqual(before); await restoredDb.close(); restoredDb = undefined;
      console.info('Exact stopped-source database and original/derivative/thumbnail snapshots restored before target service writes.');
      restoredRuntime = await runtime(restoreUrl!, restoredRoot);
      const restoredDiscovery = await request(restoredRuntime, '/.well-known/ossie'); expect(restoredDiscovery.data.instance).toEqual(discovery.data.instance);
      for (const s of subjects) {
        expect((await extension(restoredRuntime, '/session', s.auth.credential)).data.session.id).toBe(s.auth.sessionId);
        expect((await extension(restoredRuntime, '/session', s.auth.credential)).data.user.id).toBe(s.userId);
        expect((await request(restoredRuntime, `/api/contents/${s.contentId}`, s.client)).data.draft).toEqual(s.savedDraft);
        expect((await request(restoredRuntime, `/api/contents/${s.contentId}/publications/${s.publicationId}`, s.client)).data.draft).toEqual(s.publishedDraft);
        expect(s.savedDraft.title).not.toBe(s.publishedDraft.title);
        const publicRead = await request(restoredRuntime, s.path); expect(publicRead.status).toBe(200); expect(publicRead.data.draft).toEqual(s.publishedDraft);
        const links = await request(restoredRuntime, `/api/contents/${s.contentId}/links`, s.client); expect(links.status).toBe(200); expect(JSON.stringify(links.data)).toContain(publicOrigin);
        expect((await request(restoredRuntime, s.metricsPath, s.client)).data).toEqual(s.metrics);
        expect((await request(restoredRuntime, `/api/contents/${s.contentId}/history`, s.client)).status).toBe(200);
        const other = subjects.find(row => row !== s)!;
        for (const path of [`/api/contents/${s.contentId}`, `/api/contents/${s.contentId}/history`, `/api/contents/${s.contentId}/publications/${s.publicationId}`]) {
          const denied = await request(restoredRuntime, path, other.client); expect(denied.status).toBe(404); expect(JSON.stringify(denied.data)).not.toContain(s.publishedDraft.title);
          expect((await request(restoredRuntime, path)).status).toBe(401);
        }
        for (const slug of ['revoked', 'expired']) {
          const unavailable = s.path.replace('/active', '/' + slug);
          expect((await request(restoredRuntime, unavailable)).status).toBe(404);
          expect((await fetch(restoredRuntime.origin + unavailable + `/media/${s.selectedAssetId}/original`)).status).toBe(404);
        }
        const assets = await restoredRuntime.db`SELECT id::text,original_key,thumbnail_key FROM media_assets WHERE project_id=${s.projectId}`;
        for (const asset of assets) for (const variant of ['original', 'thumbnail'] as const) {
          const path = `/api/projects/${s.projectId}/media/${asset.id}/${variant}`;
          const read = await fetch(restoredRuntime.origin + path, { headers: { cookie: s.client.cookie } }); expect(read.status).toBe(200);
          expect(digest(new Uint8Array(await read.arrayBuffer()))).toBe(sourceFiles[variant === 'original' ? asset.original_key : asset.thumbnail_key]!.hash);
          expect((await fetch(restoredRuntime.origin + path, { headers: { cookie: other.client.cookie } })).status).toBe(404);
        }
        const selected = assets.find((asset: { id: string }) => asset.id === s.selectedAssetId)!;
        const publicMedia = await fetch(restoredRuntime.origin + s.path + `/media/${s.selectedAssetId}/original`); expect(publicMedia.status).toBe(200);
        expect(digest(new Uint8Array(await publicMedia.arrayBuffer()))).toBe(sourceFiles[selected.original_key]!.hash);
        if (s.kind === 'document') expect((await fetch(restoredRuntime.origin + s.path + `/media/${s.originalAssetId}/original`)).status).toBe(404);
        // Read-only verification must not add visits, authoring history or Audit.
        expect(await snapshot(restoredRuntime.db)).toEqual(before);
      }
      for (const s of subjects) await signin(restoredRuntime, s.client, instanceId);
      await restoredRuntime.close(); restoredRuntime = undefined;
      await noBackends(restoreUrl!);
      console.info('Restored both-kind HTTP authority/media/analytics and preserved server extension protocol passed; no TLS/native-browser claim.');
    } finally {
      try { await sourceRuntime?.close(); } finally {
        try { await restoredRuntime?.close(); } finally {
          try { await sourceDb?.close(); await restoredDb?.close(); } finally { await rm(root, { recursive: true, force: true }); }
        }
      }
    }
  }, 90_000);
});
