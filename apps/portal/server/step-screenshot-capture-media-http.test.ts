import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, editDraftLabel, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { createContent } from './content-store';
import type { Session } from './core';

// Real cookie/Bearer API, PostgreSQL and Hocuspocus. PNG acquisition is synthetic;
// no native browser grant, screenshot, extension storage or automatic Attach claim.
const fixture = createHttpFixture(undefined, { schemaPrefix: 'ossie_step_capture160_http' });
let storageRoot: string, service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>, api: ReturnType<typeof createApi>;
type Connection = { doc: Y.Doc; ready: () => Promise<void>; close: () => Promise<void> };
const connections: Connection[] = [];
beforeAll(async () => {
  const url = new URL(Bun.env.DATABASE_URL ?? '');
  if (url.hostname !== '127.0.0.1' || url.port !== '5432' || url.pathname !== '/ossie_rebuild' || url.search)
    throw Error('Use only the authorized local fixture database.');
  storageRoot = await mkdtemp('/tmp/ossie-step-capture160-http-');
  await fixture.setup();
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
  api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(request, listener) { return request.headers.get('upgrade') ? service.adapter.handleUpgrade(request, listener) : api(request); } });
});
afterAll(async () => {
  try { for (const connection of connections) await connection.close(); }
  finally {
    try { await service?.close(); }
    finally { server?.stop(true); try { await fixture.teardown(); } finally { if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); } }
  }
  console.info('Closed step-capture160 HTTP fixture', JSON.stringify({ schema: fixture.schema, storageRoot }));
});
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
async function wait(check: () => boolean | Promise<boolean>, label: string) {
  const deadline = Date.now() + 10000;
  while (!await check()) { if (Date.now() > deadline) throw Error(`Timed out: ${label}`); await Bun.sleep(20); }
}
async function request(path: string, client?: Client, body?: object) {
  const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET',
    headers: { ...(client ? { cookie: client.cookie } : {}), ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function bearer(path: string, credential: string, body?: FormData | object) {
  const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function authorize(client: Client, actorId: string) {
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id as string;
  const code = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
  const credential = randomBytes(32).toString('base64url');
  expect((await fixture.request('/api/extension/authorizations', client, { operationId: crypto.randomUUID(), instanceId,
    code, codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: hash(credential) })).status).toBe(201);
  const exchanged = await bearer('/api/extension/session/exchange', '', { instanceId, code, codeVerifier: verifier, credential });
  expect(exchanged.status).toBe(201); expect(exchanged.data.user.id).toBe(actorId);
  expect(Date.parse(exchanged.data.session.expiresAt)).toBeGreaterThan(Date.now());
  return { credential, instanceId };
}
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
function connect(client: Client, contentId: string): Connection {
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${contentId}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${contentId}:1`, document: doc, token: '', flushDelay: false });
  provider.attach(); let closed = false;
  const connection = { doc, ready: () => wait(() => provider.isSynced && !provider.hasUnsyncedChanges, 'actual provider synced'),
    async close() { if (closed) return; closed = true; provider.destroy(); websocket.destroy(); doc.destroy(); } };
  connections.push(connection); return connection;
}
async function setup(label: string) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const bytes = await sharp({ create: { width: 40, height: 30, channels: 4, background: '#6748ee' } }).png().toBuffer();
  const upload = await fetch(`${server.url.origin}/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=original160.png`, {
    method: 'POST', headers: { cookie: actor.client.cookie, origin: fixture.origin, 'content-type': 'image/png' }, body: new Uint8Array(bytes) });
  expect(upload.status).toBe(201); const assetId = (await upload.json()).asset.id as string;
  const initial = buildCaptureDraft('document', 'Original Step160', 'Keep this immutable original', [{ assetId, width: 40, height: 30,
    instruction: 'Stable existing Step', altText: 'Original purple screenshot', sourceUrl: 'https://example.test/original160', click: { x: .2, y: .3 } }]);
  if (initial.canonical.kind !== 'document') throw Error('Expected Document fixture');
  const stepId = initial.canonical.sections[0]!.blocks[0]!.id;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, initial, 'capture', [assetId]));
  const contentId = created.content.id as string;
  const published = await request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: created.content.revision, draftDigest: hash(JSON.stringify(initial.canonical)) });
  expect(published.status).toBe(200);
  expect((await request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId: published.data.operation.publication.id, name: 'Original160', slug: 'original160', expiresAt: null })).status).toBe(200);
  const connection = connect(actor.client, contentId); await connection.ready();
  const removal = await request(`/api/contents/${contentId}/steps/${stepId}/removal-review?generation=1`, actor.client);
  expect(removal.status).toBe(200);
  expect((await request(`/api/contents/${contentId}/removal-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, stepId, assetId, baselineDigest: removal.data.baselineDigest, confirmation: true })).status).toBe(200);
  await connection.ready();
  const extension = await authorize(actor.client, actor.userId);
  const media = (await fixture.db`SELECT * FROM media_assets WHERE id=${assetId}`)[0];
  return { actor, organizationId, projectId, contentId, stepId, assetId, bytes, media, connection,
    thumbnailBytes: await readFile(join(storageRoot, media.thumbnail_key)), ...extension };
}
type Scope = Awaited<ReturnType<typeof setup>>;
const operationPath = (scope: Scope, operationId: string) => `/api/extension/projects/${scope.projectId}/step-screenshot-capture-operations/${operationId}`;
const preflightPath = (scope: Scope) => `/api/extension/projects/${scope.projectId}/step-screenshot-capture-target-review`;
async function prepare(scope: Scope): Promise<StepScreenshotCaptureTarget> {
  const response = await request(`/api/contents/${scope.contentId}/steps/${scope.stepId}/screenshot-capture-target?generation=1&projectId=${scope.projectId}`, scope.actor.client);
  expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.data.target).toMatchObject({ contentId: scope.contentId, stepId: scope.stepId, generation: 1 });
  expect(response.data.target.baselineDigest).toMatch(/^[a-f0-9]{64}$/);
  expect(response.data.target.causalSequence).toMatch(/^(0|[1-9][0-9]*)$/);
  return response.data.target;
}
function image(target: StepScreenshotCaptureTarget, bytes: Uint8Array) {
  const form = new FormData(); form.set('metadata', JSON.stringify({ target }));
  form.set('screenshot', new File([new Uint8Array(bytes)], 'untrusted-page-label.png', { type: 'image/png' })); return form;
}
async function pins(scope: Scope) {
  return { content: (await fixture.db`SELECT * FROM contents WHERE id=${scope.contentId}`)[0],
    draft: (await fixture.db`SELECT * FROM content_drafts WHERE content_id=${scope.contentId}`)[0],
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${scope.contentId} ORDER BY revision`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${scope.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${scope.contentId} ORDER BY id`,
    links: await fixture.db`SELECT * FROM document_links WHERE project_id=${scope.projectId} ORDER BY id`,
    visits: await fixture.db`SELECT * FROM document_link_visits WHERE project_id=${scope.projectId} ORDER BY id`,
    events: await fixture.db`SELECT * FROM document_link_events WHERE project_id=${scope.projectId} ORDER BY id`,
    sessions: await fixture.db`SELECT * FROM capture_sessions WHERE project_id=${scope.projectId} ORDER BY id`,
    actions: await fixture.db`SELECT a.* FROM capture_actions a JOIN capture_sessions s ON s.id=a.session_id WHERE s.project_id=${scope.projectId} ORDER BY a.id`,
    project: (await fixture.db`SELECT * FROM projects WHERE id=${scope.projectId}`)[0],
    assets: await fixture.db`SELECT * FROM media_assets WHERE project_id=${scope.projectId} ORDER BY id`,
    operations: await fixture.db`SELECT * FROM step_screenshot_capture_operations WHERE project_id=${scope.projectId} ORDER BY id`,
    audit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${scope.projectId} ORDER BY id`,
    cleanup: await fixture.db`SELECT * FROM media_file_cleanup ORDER BY storage_key` };
}
function unchangedDraft(before: Awaited<ReturnType<typeof pins>>, after: Awaited<ReturnType<typeof pins>>) {
  for (const key of ['content', 'draft', 'history', 'references', 'publications', 'links', 'visits', 'events', 'sessions', 'actions'] as const) expect(after[key]).toEqual(before[key]);
}
async function originalBytes(scope: Scope) {
  expect(await readFile(join(storageRoot, scope.media.original_key))).toEqual(scope.bytes);
  expect(await readFile(join(storageRoot, scope.media.thumbnail_key))).toEqual(scope.thumbnailBytes);
}

test('real portal preparation and one-shot PNG confirmation/replay never edit the Step or create workflow rows', async () => {
  const scope = await setup('step-capture160-new'), before = await pins(scope), target = await prepare(scope);
  expect(await pins(scope)).toEqual(before);
  const checked = await bearer(preflightPath(scope), scope.credential, { target });
  expect(checked.status).toBe(200); expect(checked.data).toEqual({ target });
  expect(checked.headers.get('cache-control')).toBe('no-store');
  expect(checked.headers.get('x-content-type-options')).toBe('nosniff');
  expect(checked.headers.get('referrer-policy')).toBe('no-referrer');
  expect(await pins(scope)).toEqual(before);
  const operationId = crypto.randomUUID(), path = operationPath(scope, operationId);
  expect((await bearer(path, scope.credential)).data.operation).toBeNull(); expect(await pins(scope)).toEqual(before);
  const bytes = await sharp({ create: { width: 48, height: 32, channels: 4, background: '#138573' } }).png().toBuffer();
  const saved = await bearer(path, scope.credential, image(target, bytes));
  expect(saved.status).toBe(201); expect(saved.data.recovered).toBe(false);
  expect(saved.data.operation).toMatchObject({ operationId, target, projectId: scope.projectId,
    organizationId: scope.organizationId, instanceId: scope.instanceId, origin: fixture.origin, duplicate: false });
  const after = await pins(scope); unchangedDraft(before, after);
  expect(after.assets.length).toBe(before.assets.length + 1); expect(after.operations).toHaveLength(1);
  expect(after.project.revision).toBe(before.project.revision + 1);
  expect(after.audit.slice(0, before.audit.length)).toEqual(before.audit);
  expect(after.audit.slice(before.audit.length)).toHaveLength(1);
  expect(after.audit.at(-1)).toMatchObject({ actor_id: scope.actor.userId, target_id: scope.projectId, operation: 'media.captured' });
  const asset = after.assets.find((row: { id: string }) => row.id === saved.data.operation.assetId)!;
  expect(asset).toMatchObject({ source_type: 'capture', has_capture: true, width: 48, height: 32, sha256: hash(bytes), filename: 'Screenshot.png' });
  expect(await readFile(join(storageRoot, asset.original_key))).toEqual(bytes); expect(after.cleanup).toEqual(before.cleanup);
  expect((await bearer(path, scope.credential)).data.operation).toEqual(saved.data.operation);
  const replay = await bearer(path, scope.credential, image(target, bytes));
  expect(replay.status).toBe(200); expect(replay.data).toEqual({ operation: saved.data.operation, recovered: true });
  expect(await pins(scope)).toEqual(after); await originalBytes(scope);
});

test('same SHA reuses immutable upload metadata; identical UUID namespaces cannot alias upload and screenshot receipts', async () => {
  const scope = await setup('step-capture160-reuse'), target = await prepare(scope), operationId = crypto.randomUUID();
  const uploadPath = `/api/projects/${scope.projectId}/media/uploads/${operationId}?filename=original160.png`;
  const uploaded = await fetch(server.url.origin + uploadPath, { method: 'POST', headers: { cookie: scope.actor.client.cookie,
    origin: fixture.origin, 'content-type': 'image/png' }, body: new Uint8Array(scope.bytes) });
  expect(uploaded.status).toBe(200);
  const before = await pins(scope), path = operationPath(scope, operationId);
  expect((await bearer(path, scope.credential)).data.operation).toBeNull();
  const saved = await bearer(path, scope.credential, image(target, scope.bytes));
  expect(saved.status).toBe(201); expect(saved.data.operation).toMatchObject({ assetId: scope.assetId, duplicate: true, operationId });
  const after = await pins(scope); unchangedDraft(before, after);
  expect(after.assets).toEqual(before.assets.map((row: Record<string, unknown>) => row.id === scope.assetId ? { ...row, has_capture: true } : row));
  expect(after.project.revision).toBe(before.project.revision + 1);
  expect(after.audit.slice(0, before.audit.length)).toEqual(before.audit);
  expect(after.audit.slice(before.audit.length)).toHaveLength(1);
  expect(after.audit.at(-1)).toMatchObject({ actor_id: scope.actor.userId, operation: 'media.captured' });
  expect(after.operations).toHaveLength(1); expect(after.cleanup).toEqual(before.cleanup);
  const uploadRows: Array<{ asset_id: string }> = await fixture.db`SELECT asset_id FROM media_upload_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${operationId}`;
  const screenshotRows: Array<{ asset_id: string }> = await fixture.db`SELECT asset_id FROM step_screenshot_capture_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${operationId}::uuid`;
  expect(uploadRows).toEqual([{ asset_id: scope.assetId }]); expect(screenshotRows).toEqual([{ asset_id: scope.assetId }]);
  expect((await bearer(path, scope.credential)).data.operation).toEqual(saved.data.operation);
  const uploadReceipt = await request(`/api/projects/${scope.projectId}/media/uploads/${operationId}`, scope.actor.client);
  expect(uploadReceipt.status).toBe(200); expect(uploadReceipt.data.asset.id).toBe(scope.assetId);
  expect(uploadReceipt.data.asset.filename).toBe('original160.png'); expect(uploadReceipt.data.duplicate).toBe(true);
  expect(await pins(scope)).toEqual(after); await originalBytes(scope);
});

test('own target edits away and back refuse stale new pixels but preserve exact confirmed operation recovery', async () => {
  const scope = await setup('step-capture160-causal'), target = await prepare(scope), operationId = crypto.randomUUID();
  const saved = await bearer(operationPath(scope, operationId), scope.credential, image(target, scope.bytes)); expect(saved.status).toBe(201);
  const baseline = await pins(scope), alt = (scope.connection.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(scope.stepId)!.get('altText') as Y.Text;
  const original = alt.toString();
  editDraftLabel(scope.connection.doc, { type: 'step', id: scope.stepId, field: 'altText' }, 'Changed hidden description', {});
  await wait(async () => (await pins(scope)).draft.revision === baseline.draft.revision + 1, 'first authoritative target change');
  editDraftLabel(scope.connection.doc, { type: 'step', id: scope.stepId, field: 'altText' }, original, {});
  await wait(async () => (await pins(scope)).draft.revision === baseline.draft.revision + 2, 'second authoritative target change');
  const fresh = await prepare(scope); expect(fresh.baselineDigest).toBe(target.baselineDigest);
  expect(BigInt(fresh.causalSequence)).toBeGreaterThan(BigInt(target.causalSequence));
  const before = await pins(scope);
  const stale = await bearer(preflightPath(scope), scope.credential, { target });
  expect(stale.status).toBe(409); expect(stale.data).not.toHaveProperty('target');
  expect(await pins(scope)).toEqual(before);
  const checked = await bearer(preflightPath(scope), scope.credential, { target: fresh });
  expect(checked.status).toBe(200); expect(checked.data).toEqual({ target: fresh }); expect(await pins(scope)).toEqual(before);
  const refused = await bearer(operationPath(scope, crypto.randomUUID()), scope.credential, image(target, scope.bytes));
  expect(refused.status).toBe(409); const after = await pins(scope); unchangedDraft(before, after);
  for (const key of ['project', 'assets', 'operations', 'audit'] as const) expect(after[key]).toEqual(before[key]);
  // Failed writes reserve exactly two cleanup keys; reads and exact confirmed
  // replay must not create further reservations or silently capture a new target.
  expect(after.cleanup.length).toBe(before.cleanup.length + 2);
  expect((await bearer(operationPath(scope, operationId), scope.credential)).data.operation).toEqual(saved.data.operation);
  expect((await bearer(operationPath(scope, operationId), scope.credential, image(target, scope.bytes))).data).toEqual({ operation: saved.data.operation, recovered: true });
  expect(await pins(scope)).toEqual(after); await originalBytes(scope);
});

test('normal cookie/Bearer boundaries and real credential retirement deny private target and media receipts', async () => {
  const scope = await setup('step-capture160-denied'), target = await prepare(scope), operationId = crypto.randomUUID();
  const saved = await bearer(operationPath(scope, operationId), scope.credential, image(target, scope.bytes)); expect(saved.status).toBe(201);
  const before = await pins(scope), path = operationPath(scope, operationId);
  expect((await request(path, scope.actor.client)).status).toBe(401);
  const portalPost = await request(preflightPath(scope), scope.actor.client, { target });
  expect(portalPost.status).toBe(403); expect(portalPost.data).not.toHaveProperty('target');
  // Portal Origin is rejected before credentials. Without that Origin, a real
  // cookie still cannot stand in for the independent extension Bearer session.
  const cookieOnly = await fetch(server.url.origin + preflightPath(scope), { method: 'POST',
    headers: { cookie: scope.actor.client.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ target }) });
  expect(cookieOnly.status).toBe(401); expect(await cookieOnly.json()).not.toHaveProperty('target');
  const targetPath = `/api/contents/${scope.contentId}/steps/${scope.stepId}/screenshot-capture-target?generation=1&projectId=${scope.projectId}`;
  expect((await bearer(targetPath, scope.credential)).status).toBe(401);
  const foreign = await fixture.signup('step-capture160-foreign');
  await fixture.organization(foreign.client, 'step-capture160-foreign');
  const foreignAuth = await authorize(foreign.client, foreign.userId);
  expect((await bearer(path, foreignAuth.credential)).status).toBe(404);
  expect((await bearer(preflightPath(scope), foreignAuth.credential, { target })).status).toBe(404);
  expect((await request(targetPath, foreign.client)).status).toBe(404);
  expect(await pins(scope)).toEqual(before);
  expect((await bearer('/api/extension/session/signout', scope.credential, {})).status).toBe(200);
  expect((await bearer(path, scope.credential)).status).toBe(401);
  expect((await bearer(preflightPath(scope), scope.credential, { target })).status).toBe(401);
  expect((await bearer(path, scope.credential, image(target, scope.bytes))).status).toBe(401);
  expect(await pins(scope)).toEqual(before);
});

test('an actual aborted authorized API Request cannot create an operation or consume its original target', async () => {
  const scope = await setup('step-capture160-aborted'), target = await prepare(scope), before = await pins(scope);
  const controller = new AbortController(); controller.abort();
  const response = await api(new Request(fixture.origin + operationPath(scope, crypto.randomUUID()), { method: 'POST',
    headers: { Authorization: `Bearer ${scope.credential}` }, body: image(target, scope.bytes), signal: controller.signal }));
  expect(response.status).toBe(408); expect(await pins(scope)).toEqual(before);
  const preflight = await api(new Request(fixture.origin + preflightPath(scope), { method: 'POST',
    headers: { Authorization: `Bearer ${scope.credential}`, 'content-type': 'application/json' },
    body: JSON.stringify({ target }), signal: controller.signal }));
  expect(preflight.status).toBe(408); expect(await pins(scope)).toEqual(before);
  expect(await prepare(scope)).toEqual(target);
});

test('real operation-lock wait rechecks database-clock extension expiry before disclosing a saved receipt', async () => {
  const scope = await setup('step-capture160-expiry'), target = await prepare(scope), operationId = crypto.randomUUID();
  const path = operationPath(scope, operationId);
  expect((await bearer(path, scope.credential, image(target, scope.bytes))).status).toBe(201);
  const before = await pins(scope), lock = `${scope.actor.userId}:step-screenshot-capture:${operationId}`;
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds'
    WHERE user_id=${scope.actor.userId} AND kind='extension'`;
  let pending!: ReturnType<typeof bearer>;
  await fixture.db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${lock},0))`;
    pending = bearer(path, scope.credential);
    // Observe the real API transaction waiting for this exact operation lock,
    // then let database-clock expiry occur before releasing it. No session mock.
    await wait(async () => (await tx`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted
      AND classid=((hashtextextended(${lock},0)>>32)&4294967295)::oid
      AND objid=(hashtextextended(${lock},0)&4294967295)::oid AND objsubid=1) AS waiting`)[0].waiting,
      'owned operation advisory wait');
    await wait(async () => (await tx`SELECT expires_at<=clock_timestamp() AS expired FROM sessions
      WHERE user_id=${scope.actor.userId} AND kind='extension'`)[0].expired, 'actual extension expiry');
  });
  const denied = await pending; expect(denied.status).toBe(401); expect(denied.data).not.toHaveProperty('operation');
  const preflight = await bearer(preflightPath(scope), scope.credential, { target });
  expect(preflight.status).toBe(401); expect(preflight.data).not.toHaveProperty('target');
  expect(await pins(scope)).toEqual(before); await originalBytes(scope);
});
