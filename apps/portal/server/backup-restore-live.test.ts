import { describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { constants, readFileSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { migrate } from './database';
import { verifyMediaStorage } from './media-storage';
import { LocalAwarenessProvider } from '../src/local-awareness-provider';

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
    || url.hostname !== '127.0.0.1' || !url.port || url.port === '0'
    || !['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash)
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
async function withProvider<T>(r: Runtime, client: Client, contentId: string,
  run: (doc: Y.Doc, provider: HocuspocusProvider) => Promise<T>) {
  const Socket = WebSocket as unknown as new(url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: publicOrigin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: r.origin.replace('http:', 'ws:') + `/api/collaboration/${contentId}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc({ gc: false }), provider = new LocalAwarenessProvider({ websocketProvider: websocket,
    name: `draft:${contentId}:1`, document: doc, token: '', flushDelay: false });
  provider.attach();
  try {
    await wait(() => provider.isSynced && !provider.hasUnsyncedChanges);
    return await run(doc, provider);
  } finally {
    // Observe the native close before destroy removes the provider's listeners.
    const socket = websocket.webSocket;
    try { websocket.disconnect(); await wait(() => !socket || socket.readyState === WebSocket.CLOSED); }
    finally { provider.destroy(); websocket.destroy(); doc.destroy(); }
  }
}
async function edit(r: Runtime, client: Client, contentId: string, expectedRevision: number) {
  return withProvider(r, client, contentId, async (doc, provider) => {
    const title = doc.getMap('draft').get('title') as Y.Text;
    title.insert(title.length, ' — later saved Draft');
    await wait(async () => Number((await r.db`SELECT revision FROM contents WHERE id=${contentId}`)[0].revision) === expectedRevision + 1);
    await wait(() => !provider.hasUnsyncedChanges);
    return decodeDraft(Y.encodeStateAsUpdate(doc));
  });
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
  const detail = await request(r, `/api/contents/${contentId}`, client); expect(detail.status).toBe(200);
  let publishedDraft = detail.data.draft, publicationRevision = 1;
  let crop: { operationId: string; row: Record<string, unknown> } | null = null;
  if (kind === 'demo') {
    const screen = publishedDraft.chapters[0].screens[0], operationId = crypto.randomUUID();
    const area = { x: .1, y: .1, width: .8, height: .8 }, expected = structuredClone(publishedDraft);
    expected.chapters[0].screens[0].crop = area;
    const saved = await withProvider(r, client, contentId, async (doc) => {
      const result = await request(r, `/api/contents/${contentId}/demo-screen-crop-operations/${operationId}`, client,
        { generation: 1, action: 'save', screenId: screen.id, expectedScreenDigest: digest(JSON.stringify(screen)),
          crop: area, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
      expect(result.status).toBe(200); expect(result.data.draft).toEqual(expected);
      await wait(() => JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(doc))) === JSON.stringify(expected));
      return result;
    });
    expect(saved.data.operation).toMatchObject({ operationId, action: 'save', screenId: screen.id, revision: 2 });
    const rows = await r.db`SELECT * FROM demo_screen_crop_operations WHERE content_id=${contentId}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_id: userId, operation_id: operationId, project_id: projectId,
      content_id: contentId, generation: 1, screen_id: screen.id, action: 'save', revision: 2, source_operation_id: null,
      before_screen: screen, after_screen: expected.chapters[0].screens[0], before_digest: digest(JSON.stringify(screen)),
      after_digest: digest(JSON.stringify(expected.chapters[0].screens[0])) });
    expect(BigInt(rows[0].causal_anchor)).toBeGreaterThan(0n);
    publishedDraft = expected; publicationRevision = 2; crop = { operationId, row: rows[0] };
  }
  const published = await request(r, `/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, client,
    { generation: 1, revision: publicationRevision, draftDigest: digest(JSON.stringify(publishedDraft)) });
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
  const savedDraft = await edit(r, client, contentId, publicationRevision), savedRevision = publicationRevision + 1;
  await wait(() => Date.parse(expired.expiresAt) <= Date.now());
  const day = new Date().toISOString().slice(0, 10), metricsPath = `/api/contents/${contentId}/links/${active.id}/analytics?from=${day}&to=${day}`;
  const metrics = await request(r, metricsPath, client); expect(metrics.status).toBe(200); expect(metrics.data.views).toBe(1);
  const history = await r.db`SELECT h.id::text,h.revision,h.encoded_state,h.projection,a.id::text AS audit FROM content_history h
    JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${contentId} ORDER BY h.revision`;
  expect(history.map((row: { revision: number }) => row.revision)).toEqual(Array.from({ length: savedRevision }, (_, index) => index + 1));
  for (const row of history) expect(decodeDraft(row.encoded_state)).toEqual(row.projection);
  expect(history.at(-1).projection).toEqual(savedDraft);
  const subject = { kind, label, client, userId, organizationId, projectId, contentId, publicationId, publishedDraft, savedDraft,
    savedRevision, crop, auth, selectedAssetId, originalAssetId: uploaded.asset.id as string, path, metricsPath, metrics: metrics.data, history };
  const lifecycle = await cycleLifecycle(r, subject);
  return { ...subject, lifecycle };
}
type LifecycleSubject = { kind: 'document' | 'demo'; client: Client; userId: string; organizationId: string;
  projectId: string; contentId: string; savedRevision: number; savedDraft: { title: string }; selectedAssetId: string; path: string };
async function publicState(r: Runtime, s: LifecycleSubject, available: boolean) {
  const result: Record<string, unknown> = {};
  for (const suffix of ['', `/media/${s.selectedAssetId}/original`, `/media/${s.selectedAssetId}/thumbnail`]) {
    const response = await fetch(r.origin + s.path + suffix, { signal: AbortSignal.timeout(8000) });
    expect(response.status).toBe(available ? 200 : 404);
    if (!available) expect(await response.json()).toEqual({ error: 'This Link is unavailable.' });
    else result[suffix] = suffix ? digest(new Uint8Array(await response.arrayBuffer())) : await response.json();
  }
  for (const slug of ['revoked', 'expired']) {
    const response = await fetch(r.origin + s.path.replace('/active', '/' + slug), { signal: AbortSignal.timeout(8000) });
    expect(response.status).toBe(404); expect(await response.json()).toEqual({ error: 'This Link is unavailable.' });
  }
  return result;
}
async function cycleLifecycle(r: Runtime, s: LifecycleSubject) {
  const publicBefore = await publicState(r, s, true), result = [];
  const expectedDependencies = { links: 3, activeLinks: 1, expiredLinks: 1, revokedLinks: 1,
    publications: 1, historyVersions: s.savedRevision, referencedMedia: 1 };
  for (const [index, action] of ['delete', 'restore'].entries()) {
    const before = await snapshot(r.db), content = (await r.db`SELECT * FROM contents WHERE id=${s.contentId}`)[0];
    const project = (await r.db`SELECT * FROM projects WHERE id=${s.projectId}`)[0];
    const oldAudit = await r.db`SELECT * FROM audit_events ORDER BY id`;
    const oldOperations = await r.db`SELECT * FROM content_lifecycle_operations ORDER BY id`;
    const review = await request(r, `/api/contents/${s.contentId}/lifecycle?kind=${s.kind}`, s.client);
    expect(review.status).toBe(200); expect(review.data.dependencies).toEqual(expectedDependencies);
    expect(review.data.content).toMatchObject({ id: s.contentId, kind: s.kind, generation: 1,
      revision: s.savedRevision, lifecycleRevision: index + 1, title: s.savedDraft.title });
    expect(await snapshot(r.db)).toEqual(before);
    const proposal = { kind: s.kind, expectedGeneration: 1, expectedRevision: s.savedRevision, expectedLifecycleRevision: index + 1,
      ...(action === 'delete' ? { confirmationTitle: s.savedDraft.title, dependencies: expectedDependencies } : {}) };
    const operationId = crypto.randomUUID(), changed = await request(r,
      `/api/contents/${s.contentId}/lifecycle-${action}-operations/${operationId}`, s.client, proposal);
    expect(changed.status).toBe(200);
    const receipt = changed.data.operation, text = JSON.stringify(receipt), proposalDigest = digest(JSON.stringify({ contentId: s.contentId, action, proposal }));
    expect(receipt).toMatchObject({ operationId, actorId: s.userId, action, review: { content: { id: s.contentId,
      kind: s.kind, generation: 1, revision: s.savedRevision, lifecycleRevision: index + 2 } } });
    const operations = await r.db`SELECT * FROM content_lifecycle_operations ORDER BY id`;
    const audits = await r.db`SELECT * FROM audit_events ORDER BY id`;
    expect(operations.slice(0, -1)).toEqual(oldOperations); expect(audits.slice(0, -1)).toEqual(oldAudit);
    expect(operations).toHaveLength(oldOperations.length + 1); expect(audits).toHaveLength(oldAudit.length + 1);
    const row = operations.at(-1), audit = audits.at(-1);
    expect(row).toMatchObject({ actor_id: s.userId, operation_id: operationId, project_id: s.projectId, content_id: s.contentId,
      kind: s.kind, action, proposal_digest: proposalDigest, receipt_text: text, receipt_digest: digest(text), audit_event_id: audit.id });
    expect(audit).toMatchObject({ actor_id: s.userId, organization_id: s.organizationId, project_id: s.projectId, target_id: s.contentId,
      operation: `content.${s.kind}.${action === 'delete' ? 'deleted' : 'restored'}`, summary: { operationId, kind: s.kind,
        previousLifecycleRevision: index + 1, previousLifecycleAuditId: content.lifecycle_audit_id, proposalDigest, receiptDigest: digest(text) } });
    const next = (await r.db`SELECT * FROM contents WHERE id=${s.contentId}`)[0];
    expect(next).toEqual({ ...content, lifecycle_revision: index + 2, lifecycle_audit_id: audit.id,
      deleted_at: action === 'delete' ? new Date(receipt.review.asOf) : null,
      recovery_deadline: action === 'delete' ? new Date(Date.parse(receipt.review.asOf) + 30 * 86400000) : null });
    const nextProject = (await r.db`SELECT * FROM projects WHERE id=${s.projectId}`)[0];
    expect(nextProject).toEqual({ ...project, revision: project.revision + 1, updated_at: nextProject.updated_at });
    const after = await snapshot(r.db);
    for (const table of Object.keys(before)) if (!['contents', 'projects', 'audit_events', 'content_lifecycle_operations'].includes(table))
      expect(after[table]).toEqual(before[table]);
    const publicAfter = await publicState(r, s, action === 'restore');
    if (action === 'restore') expect(publicAfter).toEqual(publicBefore);
    expect(await snapshot(r.db)).toEqual(after);
    result.push({ operationId, action, row, audit, receipt });
  }
  const rows = await r.db`SELECT * FROM content_lifecycle_operations WHERE content_id=${s.contentId} ORDER BY id`;
  expect(rows).toEqual(result.map(value => value.row));
  return result;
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
type ArchiveIdentity = { pid: number; start: string; command: string; exitCode: number | null;
  retired: boolean; pipesSettled: boolean; stdoutBytes: number; stderrBytes: number };
function processStart(pid: number) {
  try { const value = readFileSync(`/proc/${pid}/stat`, 'utf8'); return value.slice(value.lastIndexOf(')') + 2).split(' ')[19] ?? null; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw Error('Owned archive process identity unavailable.'); }
}
async function bounded<T>(task: Promise<T>, milliseconds: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([task, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('Owned archive process deadline exceeded; diagnostics withheld.')), milliseconds);
  })]); } finally { clearTimeout(timer); }
}
async function command(url: URL, args: string[], identities: ArchiveIdentity[]) {
  const env = { PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), PATH: Bun.env.PATH ?? '/usr/bin:/bin' };
  const child = Bun.spawn(args, { env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const identity = { pid: child.pid, start: processStart(child.pid) ?? '', command: args[0]!, exitCode: null as number | null,
    retired: false, pipesSettled: false, stdoutBytes: 0, stderrBytes: 0 };
  identities.push(identity);
  let output = '', outputFailure = false;
  function kill() { if (child.exitCode === null && processStart(identity.pid) === identity.start) child.kill('SIGKILL'); }
  async function drain(stream: ReadableStream<Uint8Array>, field: 'stdoutBytes' | 'stderrBytes') {
    const reader = stream.getReader();
    try { for (;;) { const next = await reader.read(); if (next.done) return;
      identity[field] += next.value.byteLength;
      if (identity[field] > 2 * 1024 * 1024) { outputFailure = true; kill(); throw Error('Owned archive output bound exceeded.'); }
      if (field === 'stdoutBytes') output += Buffer.from(next.value).toString();
    } } finally { reader.releaseLock(); }
  }
  // Every reader settles before completion, even when the other pipe fails.
  const completion = Promise.allSettled([child.exited, drain(child.stdout, 'stdoutBytes'), drain(child.stderr, 'stderrBytes')] as const)
    .then(results => { identity.pipesSettled = true; const exit = results[0];
      if (exit.status === 'fulfilled') identity.exitCode = exit.value;
      if (results.some(value => value.status === 'rejected') || exit.status !== 'fulfilled')
        throw Error('Owned archive pipe settlement failed; diagnostics withheld.');
      return exit.value;
    });
  void completion.catch(() => {});
  try {
    if (!Number.isSafeInteger(identity.pid) || identity.pid <= 0 || !/^\d+$/.test(identity.start))
      throw Error('Owned archive positive process identity unavailable.');
    const code = await bounded(completion, 15000);
    if (code !== 0 || outputFailure) throw Error('Owned database archive command failed; private diagnostics withheld.');
    return output;
  } finally {
    kill(); const settled = await bounded(Promise.allSettled([child.exited, completion]), 3000);
    identity.retired = !!identity.start && processStart(identity.pid) !== identity.start;
    if (!identity.retired) throw Error('Owned archive process retirement unverified; resources retained.');
    if (outputFailure || settled.some(value => value.status === 'rejected'))
      throw Error('Owned archive pipe settlement failed; diagnostics withheld.');
  }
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
    const evidence = await mkdtemp('/tmp/ossie-backup188-evidence-'), proofPath = join(evidence, 'proof.json');
    const identities: ArchiveIdentity[] = [];
    const proof: Record<string, unknown> = { scope: 'Stopped-source synthetic real HTTP/SQL and PostgreSQL archive restore; no native extension/TLS/origin relocation.',
      sourceDatabase: source.pathname.slice(1), restoreDatabase: restored.pathname.slice(1), root, sourceRoot, restoredRoot,
      evidence, identities, cleanup: { rootRemoved: false, resourcesRetained: true } };
    async function writeProof() { const file = await open(proofPath, 'w', 0o600);
      try { await file.writeFile(JSON.stringify(proof, null, 2)); await file.sync(); } finally { await file.close(); } }
    let sourceRuntime: Runtime | undefined, restoredRuntime: Runtime | undefined;
    let sourceDb: SQL | undefined = new SQL({ url: sourceUrl!, max: 1 }), restoredDb: SQL | undefined = new SQL({ url: restoreUrl!, max: 1 });
    try {
      await writeProof();
      expect((await lstat(root)).mode & 0o777).toBe(0o700); expect((await lstat(evidence)).mode & 0o777).toBe(0o700);
      await empty(sourceDb, source.pathname.slice(1)); await empty(restoredDb, restored.pathname.slice(1));
      await migrate(sourceDb); await verifyMediaStorage(sourceDb, { storageRoot: sourceRoot, maxFileBytes: 1048576 });
      const inventory = (await readdir(new URL('./migrations', import.meta.url))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
      const ledger = await sourceDb`SELECT name FROM schema_migrations ORDER BY name`;
      expect(ledger.map((row: { name: string }) => row.name)).toEqual(inventory);
      proof.inventory = inventory; proof.migrationCount = inventory.length;
      await sourceDb.close(); sourceDb = undefined; await restoredDb.close(); restoredDb = undefined;
      sourceRuntime = await runtime(sourceUrl!, sourceRoot);
      proof.sourceOrigin = sourceRuntime.origin;
      const discovery = await request(sourceRuntime, '/.well-known/ossie'); expect(discovery.status).toBe(200);
      const instanceId = discovery.data.instance.id as string;
      const subjects = [await seeded(sourceRuntime, 'document', instanceId), await seeded(sourceRuntime, 'demo', instanceId)];
      const sourceOrigin = sourceRuntime.origin;
      proof.sourceOrigin = sourceOrigin;
      proof.subjects = subjects.map(s => ({ kind: s.kind, contentId: s.contentId, projectId: s.projectId,
        generation: 1, savedRevision: s.savedRevision, historyCount: s.history.length, publicationId: s.publicationId,
        cropOperationId: s.crop?.operationId ?? null,
        lifecycle: s.lifecycle.map(value => ({ operationId: value.operationId, action: value.action,
          lifecycleRevision: value.receipt.review.content.lifecycleRevision, auditId: value.audit.id,
          proposalDigest: value.row.proposal_digest, receiptDigest: value.row.receipt_digest })) }));
      expect((await sourceRuntime.db`SELECT * FROM demo_screen_crop_operations`)).toHaveLength(1);
      expect((await sourceRuntime.db`SELECT * FROM content_lifecycle_operations`)).toHaveLength(4);
      const fences = await sourceRuntime.db`SELECT lifecycle_revision,deleted_at FROM contents ORDER BY id`;
      expect(fences).toEqual([{ lifecycle_revision: 3, deleted_at: null }, { lifecycle_revision: 3, deleted_at: null }]);
      await sourceRuntime.close(); sourceRuntime = undefined;
      expect(await fetch(sourceOrigin + '/.well-known/ossie', { signal: AbortSignal.timeout(500) }).then(() => true, () => false)).toBe(false);
      await noBackends(sourceUrl!);
      proof.sourceStopped = true;
      // Baseline is taken only after every source service/provider has stopped.
      sourceDb = new SQL({ url: sourceUrl!, max: 1 }); const before = await snapshot(sourceDb); await sourceDb.close(); sourceDb = undefined;
      const sourceFiles = await media(sourceRoot); expect(Object.keys(sourceFiles).length).toBe(6);
      proof.databaseSnapshot = before; proof.mediaSnapshot = sourceFiles; await writeProof();
      const archive = join(root, 'snapshot.dump'); const reserved = await open(archive, 'wx', 0o600); await reserved.close();
      await command(source, ['pg_dump', '--format=custom', '--exclude-extension=ulid', '--file=' + archive], identities);
      const archiveInfo = await lstat(archive); expect(archiveInfo.isFile()).toBe(true); expect(archiveInfo.mode & 0o777).toBe(0o600); expect(archiveInfo.size).toBeGreaterThan(0);
      expect(archiveInfo.size).toBeLessThanOrEqual(16 * 1024 * 1024);
      const listing = await command(source, ['pg_restore', '--list', archive], identities);
      for (const table of ['deployment_identity', 'content_history', 'document_publications', 'demo_publications', 'media_references',
        'demo_screen_crop_operations', 'content_lifecycle_operations', 'document_link_events', 'demo_link_events']) expect(listing).toContain(table);
      await command(restored, ['pg_restore', '--dbname=' + restored.pathname.slice(1), '--no-owner', '--no-acl', '--no-comments', '--single-transaction', '--exit-on-error', archive], identities);
      proof.archive = { size: archiveInfo.size, hash: digest(await readFile(archive)), cropAndLifecycleTablesListed: true };
      await mkdir(restoredRoot, { mode: 0o700 });
      for (const key of Object.keys(sourceFiles)) {
        const input = await open(join(sourceRoot, key), constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          const output = await open(join(restoredRoot, key), 'wx', 0o600);
          try { await output.writeFile(await input.readFile()); await output.sync(); } finally { await output.close(); }
        } finally { await input.close(); }
      }
      expect(await media(restoredRoot)).toEqual(sourceFiles);
      expect((await lstat(sourceRoot)).mode & 0o777).toBe(0o700); expect((await lstat(restoredRoot)).mode & 0o777).toBe(0o700);
      restoredDb = new SQL({ url: restoreUrl!, max: 1 }); expect(await snapshot(restoredDb)).toEqual(before); await restoredDb.close(); restoredDb = undefined;
      proof.exactStoppedSnapshotsRestored = true; await writeProof();
      console.info('Exact stopped-source database and original/derivative/thumbnail snapshots restored before target service writes.');
      restoredRuntime = await runtime(restoreUrl!, restoredRoot);
      proof.restoredOrigin = restoredRuntime.origin;
      const restoredDiscovery = await request(restoredRuntime, '/.well-known/ossie'); expect(restoredDiscovery.data.instance).toEqual(discovery.data.instance);
      for (const s of subjects) {
        expect((await extension(restoredRuntime, '/session', s.auth.credential)).data.session.id).toBe(s.auth.sessionId);
        expect((await extension(restoredRuntime, '/session', s.auth.credential)).data.user.id).toBe(s.userId);
        expect((await request(restoredRuntime, `/api/contents/${s.contentId}`, s.client)).data.draft).toEqual(s.savedDraft);
        expect((await request(restoredRuntime, `/api/contents/${s.contentId}/publications/${s.publicationId}`, s.client)).data.draft).toEqual(s.publishedDraft);
        const restoredContent = (await restoredRuntime.db`SELECT generation,revision,lifecycle_revision,lifecycle_audit_id,deleted_at,recovery_deadline
          FROM contents WHERE id=${s.contentId}`)[0];
        expect(restoredContent).toEqual({ generation: 1, revision: s.savedRevision, lifecycle_revision: 3,
          lifecycle_audit_id: s.lifecycle.at(-1)!.audit.id, deleted_at: null, recovery_deadline: null });
        const lifecycleRows = await restoredRuntime.db`SELECT * FROM content_lifecycle_operations WHERE content_id=${s.contentId} ORDER BY id`;
        expect(lifecycleRows).toEqual(s.lifecycle.map(value => value.row));
        if (s.crop) { const cropRows = await restoredRuntime.db`SELECT * FROM demo_screen_crop_operations WHERE content_id=${s.contentId}`;
          expect(cropRows).toEqual([s.crop.row]); }
        const history = await restoredRuntime.db`SELECT h.id::text,h.revision,h.encoded_state,h.projection,a.id::text AS audit FROM content_history h
          JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.contentId} ORDER BY h.revision`;
        expect(history).toEqual(s.history);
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
      expect(await fetch(String(proof.restoredOrigin) + '/.well-known/ossie', { signal: AbortSignal.timeout(500) }).then(() => true, () => false)).toBe(false);
      proof.restoredStopped = true; proof.verified = true;
      console.info('Restored both-kind HTTP authority/media/analytics and preserved server extension protocol passed; no TLS/native-browser claim.');
    } finally {
      const closures = await Promise.allSettled([sourceRuntime?.close(), restoredRuntime?.close(), sourceDb?.close(), restoredDb?.close()]);
      const servicesClosed = closures.every(value => value.status === 'fulfilled');
      const retired = identities.every(identity => identity.retired && identity.pipesSettled);
      const safe = servicesClosed && retired;
      if (safe) await rm(root, { recursive: true, force: true });
      proof.cleanup = { processRetirementVerified: retired, servicesAndPoolsClosed: servicesClosed,
        rootRemoved: safe, resourcesRetained: !safe, databaseDrop: 'Dedicated databases remain for exact operator cleanup.' };
      await writeProof(); console.info('Closed backup188 fixture', JSON.stringify({ root, evidence, sourceDatabase: proof.sourceDatabase,
        restoreDatabase: proof.restoreDatabase, cleanup: proof.cleanup }));
      if (!safe) throw Error('Owned backup runtime/archive retirement unverified; private resources retained.');
    }
  }, 90_000);
});
