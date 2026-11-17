import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, decodeDraft, editDraftLabel, getDocumentBody, canonicalAttachmentProposal,
  type DocumentAttachmentProposal, type DocumentDraft, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { createContent } from './content-store';
import { cleanupExpiredCaptures } from './capture-maintenance';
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
  if (url.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname) || url.search || url.hash)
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
    signal: AbortSignal.timeout(10000),
    headers: { ...(client ? { cookie: client.cookie } : {}), ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function bearer(path: string, credential: string, body?: FormData | object) {
  const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET',
    signal: AbortSignal.timeout(10000),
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
async function setup(label: string, prose?: string) {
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
  if (prose) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, initial.state);
      const paragraph = getDocumentBody(doc, stepId).get(0) as Y.XmlElement, text = new Y.XmlText();
      text.insert(0, prose); paragraph.insert(0, [text]);
      initial.state = Y.encodeStateAsUpdate(doc); initial.canonical = decodeDraft(initial.state);
    } finally { doc.destroy(); }
  }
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
    attachments: await fixture.db`SELECT * FROM document_attachment_operations WHERE content_id=${scope.contentId} ORDER BY created_at,id`,
    workflowCreates: await fixture.db`SELECT * FROM capture_create_operations WHERE actor_id=${scope.actor.userId} ORDER BY id`,
    workflowActions: await fixture.db`SELECT * FROM capture_action_operations WHERE actor_id=${scope.actor.userId} ORDER BY id`,
    workflowFinishes: await fixture.db`SELECT * FROM capture_finish_operations WHERE actor_id=${scope.actor.userId} ORDER BY id`,
    derivatives: await fixture.db`SELECT * FROM capture_derivative_assets WHERE project_id=${scope.projectId} ORDER BY asset_id`,
    uploads: await fixture.db`SELECT * FROM media_upload_operations WHERE actor_id=${scope.actor.userId} ORDER BY id`,
    audit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${scope.projectId} ORDER BY id`,
    cleanup: await fixture.db`SELECT * FROM media_file_cleanup ORDER BY storage_key` };
}
function unchangedDraft(before: Awaited<ReturnType<typeof pins>>, after: Awaited<ReturnType<typeof pins>>) {
  for (const key of ['content', 'draft', 'history', 'references', 'publications', 'links', 'visits', 'events', 'sessions', 'actions', 'attachments'] as const) expect(after[key]).toEqual(before[key]);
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

test('real independent SHA reuse survives expiry of its originating workflow without attaching the screenshot', async () => {
  const scope = await setup('step-capture187-expiry', 'Native instructions remain unchanged through workflow expiry.');
  const initial = await pins(scope), nativeBytes = Y.encodeStateAsUpdate(scope.connection.doc);
  const block = nativeStep(scope), identities = [block, block.get('title'), block.get('altText'),
    block.get('annotations'), getDocumentBody(scope.connection.doc, scope.stepId)];
  const createId = crypto.randomUUID(), actionId = crypto.randomUUID();
  const started = await bearer(`/api/extension/projects/${scope.projectId}/capture-sessions`, scope.credential,
    { operationId: createId, kind: 'document' });
  expect(started.status).toBe(201);
  const sessionId = started.data.captureSession.id as string;
  const bytes = await sharp({ create: { width: 48, height: 32, channels: 4, background: '#e18731' } }).png().toBuffer();
  expect(hash(bytes)).not.toBe(hash(scope.bytes));
  const form = new FormData();
  form.set('metadata', JSON.stringify({ instruction: 'Synthetic workflow acquisition', pageTitle: 'Private workflow page',
    sourceUrl: 'https://example.test/workflow187', viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 },
    target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
  form.set('screenshot', new File([new Uint8Array(bytes)], 'capture.png', { type: 'image/png' }));
  const captured = await bearer(`/api/extension/capture-sessions/${sessionId}/actions/${actionId}`, scope.credential, form);
  expect(captured.status).toBe(201);
  const assetId = captured.data.asset.id as string, workflow = await pins(scope);
  expect(assetId).not.toBe(scope.assetId);
  const asset = workflow.assets.find((row: { id: string }) => row.id === assetId)!;
  expect(asset).toMatchObject({ source_type: 'capture', has_capture: true, sha256: hash(bytes), width: 48, height: 32 });
  expect(workflow.assets).toHaveLength(initial.assets.length + 1);
  expect(workflow.sessions).toHaveLength(1); expect(workflow.sessions[0].id).toBe(sessionId);
  expect(workflow.actions).toHaveLength(1); expect(workflow.actions[0]).toMatchObject({ session_id: sessionId, asset_id: assetId });
  expect(workflow.operations).toHaveLength(0);
  expect(workflow.project).toEqual({ ...initial.project, revision: initial.project.revision + 2, updated_at: workflow.project.updated_at });
  expect(workflow.audit.slice(0, initial.audit.length)).toEqual(initial.audit);
  expect(workflow.audit.slice(initial.audit.length).map((row: { operation: string }) => row.operation))
    .toEqual(['capture.session.started', 'media.captured', 'capture.action.saved']);
  expect(workflow.references.filter((row: { asset_id: string }) => row.asset_id === assetId))
    .toEqual([expect.objectContaining({ asset_id: assetId, reference_kind: 'capture', reference_id: sessionId })]);
  expect(workflow.uploads).toEqual(initial.uploads);
  expect(workflow.uploads.some((row: { asset_id: string }) => row.asset_id === assetId)).toBe(false);
  expect(workflow.workflowCreates).toHaveLength(1); expect(workflow.workflowActions).toHaveLength(1);
  expect(workflow.workflowCreates[0]).toMatchObject({ actor_id: scope.actor.userId, operation_id: createId, session_id: sessionId });
  expect(workflow.workflowActions[0]).toMatchObject({ actor_id: scope.actor.userId, operation_id: actionId,
    session_id: sessionId, action_id: captured.data.action.id });
  const thumbnail = await readFile(join(storageRoot, asset.thumbnail_key));
  expect(await readFile(join(storageRoot, asset.original_key))).toEqual(bytes);

  const target = await prepare(scope), checked = await bearer(preflightPath(scope), scope.credential, { target });
  expect(checked.status).toBe(200); expect(checked.data).toEqual({ target });
  expect(await pins(scope)).toEqual(workflow);
  const operationId = crypto.randomUUID(), path = operationPath(scope, operationId);
  const saved = await bearer(path, scope.credential, image(target, bytes));
  expect(saved.status).toBe(201); expect(saved.data.recovered).toBe(false);
  expect(saved.data.operation).toMatchObject({ operationId, target, assetId, duplicate: true,
    projectId: scope.projectId, organizationId: scope.organizationId, instanceId: scope.instanceId, origin: fixture.origin });
  const confirmed = await pins(scope); unchangedDraft(workflow, confirmed);
  for (const key of ['content', 'draft', 'history', 'publications', 'links', 'visits', 'events', 'attachments'] as const)
    expect(confirmed[key]).toEqual(initial[key]);
  expect(confirmed.assets).toEqual(workflow.assets); expect(confirmed.cleanup).toEqual(workflow.cleanup);
  expect(confirmed.operations).toHaveLength(1);
  expect(confirmed.operations[0]).toMatchObject({ actor_id: scope.actor.userId, operation_id: operationId, asset_id: assetId });
  expect(confirmed.project).toEqual({ ...workflow.project, revision: workflow.project.revision + 1,
    updated_at: confirmed.project.updated_at });
  expect(confirmed.audit.slice(0, workflow.audit.length)).toEqual(workflow.audit);
  expect(confirmed.audit.slice(workflow.audit.length)).toEqual([expect.objectContaining({ actor_id: scope.actor.userId,
    project_id: scope.projectId, operation: 'media.captured', summary: { operationId, contentId: scope.contentId,
      stepId: scope.stepId, assetId, duplicate: true, byteSize: bytes.length } })]);
  for (const key of ['workflowCreates', 'workflowActions', 'workflowFinishes', 'derivatives', 'uploads'] as const)
    expect(confirmed[key]).toEqual(workflow[key]);
  expect(confirmed.workflowFinishes).toHaveLength(0); expect(confirmed.derivatives).toHaveLength(0);

  // Only the workflow clock is aged. The independent receipt came from real
  // target admission and HTTP confirmation; no seeded receipt protects it.
  await fixture.db`UPDATE capture_sessions SET started_at=clock_timestamp()-interval '31 days',
    recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${sessionId}`;
  expect(await cleanupExpiredCaptures(fixture.db)).toEqual({ expired: 1, removedAssets: 0, failed: 0 });
  const expired = await pins(scope);
  for (const key of ['content', 'draft', 'history', 'publications', 'links', 'visits', 'events', 'attachments',
    'assets', 'operations', 'workflowFinishes', 'derivatives', 'uploads', 'cleanup'] as const) expect(expired[key]).toEqual(confirmed[key]);
  expect(expired.sessions).toHaveLength(0); expect(expired.actions).toHaveLength(0);
  expect(expired.references).toEqual(confirmed.references.filter((row: { reference_kind: string; reference_id: string }) =>
    !(row.reference_kind === 'capture' && row.reference_id === sessionId)));
  expect(expired.references).toEqual(initial.references);
  expect(expired.workflowCreates).toEqual(confirmed.workflowCreates.map((row: Record<string, unknown>) =>
    ({ ...row, project_id: null, session_id: null, proposal_digest: null })));
  expect(expired.workflowActions).toEqual(confirmed.workflowActions.map((row: Record<string, unknown>) =>
    ({ ...row, project_id: null, session_id: null, action_id: null, proposal_digest: null })));
  expect(expired.project).toEqual({ ...confirmed.project, revision: confirmed.project.revision + 1,
    updated_at: expired.project.updated_at });
  expect(expired.audit.slice(0, confirmed.audit.length)).toEqual(confirmed.audit);
  expect(expired.audit.slice(confirmed.audit.length)).toEqual([expect.objectContaining({ actor_id: scope.actor.userId,
    organization_id: scope.organizationId, project_id: scope.projectId, target_id: sessionId,
    operation: 'capture.retention.cleaned', summary: { automatic: true, reason: '30-day retention', expired: true, removedAssetIds: [] } })]);
  expect(Y.encodeStateAsUpdate(scope.connection.doc)).toEqual(nativeBytes);
  [nativeStep(scope), block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(scope.connection.doc, scope.stepId)]
    .forEach((value, index) => expect(value).toBe(identities[index]));
  expect(canonicalDocument(scope)).toEqual(initial.draft.projection);

  const status = await bearer(path, scope.credential);
  expect(status.status).toBe(200); expect(status.data.operation).toEqual(saved.data.operation);
  const replay = await bearer(path, scope.credential, image(target, bytes));
  expect(replay.status).toBe(200); expect(replay.data).toEqual({ operation: saved.data.operation, recovered: true });
  const returned = await request(attachmentReturnPath(scope, operationId), scope.actor.client);
  expect(returned.status).toBe(200); expect(returned.data).toEqual({ attachmentAssetId: assetId, captureOperationId: operationId });
  const proposal = await reviewedAttachment(scope, assetId, operationId);
  expect(proposal).toMatchObject({ generation: 1, stepId: scope.stepId, assetId: null, attachmentAssetId: assetId, captureOperationId: operationId });
  expect(await pins(scope)).toEqual(expired);
  expect(Y.encodeStateAsUpdate(scope.connection.doc)).toEqual(nativeBytes);
  expect(await readFile(join(storageRoot, asset.original_key))).toEqual(bytes);
  expect(await readFile(join(storageRoot, asset.thumbnail_key))).toEqual(thumbnail);
  await originalBytes(scope);
}, 30000);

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

async function confirmedAttachment(scope: Scope, color: string) {
  const target = await prepare(scope), captureOperationId = crypto.randomUUID();
  const bytes = await sharp({ create: { width: 48, height: 32, channels: 4, background: color } }).png().toBuffer();
  const captured = await bearer(operationPath(scope, captureOperationId), scope.credential, image(target, bytes));
  expect(captured.status).toBe(201);
  expect(captured.data.operation).toMatchObject({ operationId: captureOperationId, target,
    projectId: scope.projectId, organizationId: scope.organizationId, origin: fixture.origin });
  return { target, captureOperationId, assetId: captured.data.operation.assetId as string, operation: captured.data.operation, bytes };
}
function attachmentReturnPath(scope: Scope, captureOperationId: string) {
  return `/api/contents/${scope.contentId}/steps/${scope.stepId}/screenshot-capture-attachment`
    + `?generation=1&projectId=${scope.projectId}&captureOperationId=${captureOperationId}`;
}
function attachmentReviewPath(scope: Scope, assetId: string, captureOperationId?: string) {
  return `/api/contents/${scope.contentId}/steps/${scope.stepId}/attachment-review?generation=1&attachmentAssetId=${assetId}`
    + (captureOperationId ? `&captureOperationId=${captureOperationId}` : '');
}
const attachmentPath = (scope: Scope, id: string) => `/api/contents/${scope.contentId}/attachment-operations/${id}`;
async function reviewedAttachment(scope: Scope, assetId: string, captureOperationId?: string): Promise<DocumentAttachmentProposal> {
  const before = await pins(scope), reviewed = await request(attachmentReviewPath(scope, assetId, captureOperationId), scope.actor.client);
  expect(reviewed.status).toBe(200);
  expect(reviewed.data.step).toMatchObject({ id: scope.stepId, assetId: null });
  expect(reviewed.data.attachment.id).toBe(assetId);
  if (captureOperationId) expect(reviewed.data.captureOperationId).toBe(captureOperationId);
  else expect(reviewed.data).not.toHaveProperty('captureOperationId');
  expect(await pins(scope)).toEqual(before);
  return { generation: 1, stepId: scope.stepId, assetId: null, attachmentAssetId: assetId,
    baselineDigest: reviewed.data.baselineDigest, altText: 'Reviewed newly captured screenshot', decorative: false,
    confirmation: true, ...(captureOperationId ? { captureOperationId } : {}) };
}
function nativeStep(scope: Scope) {
  return (scope.connection.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(scope.stepId)!;
}
function canonicalDocument(scope: Scope): DocumentDraft {
  const draft = decodeDraft(Y.encodeStateAsUpdate(scope.connection.doc));
  if (draft.kind !== 'document') throw Error('Expected native Document');
  return draft;
}
function attachmentChanges(scope: Scope, before: Awaited<ReturnType<typeof pins>>, after: Awaited<ReturnType<typeof pins>>, assetId: string) {
  for (const key of ['publications', 'links', 'visits', 'events', 'sessions', 'actions', 'assets', 'operations', 'cleanup'] as const)
    expect(after[key]).toEqual(before[key]);
  expect(after.draft.revision).toBe(before.draft.revision + 1);
  expect(after.project.revision).toBe(before.project.revision + 1);
  expect(after.history.slice(0, before.history.length)).toEqual(before.history);
  expect(after.history).toHaveLength(before.history.length + 1);
  expect(after.audit.slice(0, before.audit.length)).toEqual(before.audit);
  expect(after.audit).toHaveLength(before.audit.length + 1);
  expect(after.audit.at(-1)).toMatchObject({ actor_id: scope.actor.userId, target_id: scope.contentId,
    operation: 'content.draft.screenshot-attached' });
  expect(after.history.at(-1).audit_event_id).toBe(after.audit.at(-1).id);
  expect(after.attachments.slice(0, before.attachments.length)).toEqual(before.attachments);
  expect(after.attachments).toHaveLength(before.attachments.length + 1);
  for (const row of before.references) expect(after.references).toContainEqual(row);
  const added = after.references.filter((row: { asset_id: string; reference_kind: string; reference_id: string }) =>
    !before.references.some((prior: { asset_id: string; reference_kind: string; reference_id: string }) =>
      prior.asset_id === row.asset_id && prior.reference_kind === row.reference_kind && prior.reference_id === row.reference_id));
  expect(added).toHaveLength(2);
  expect(added).toEqual(expect.arrayContaining([
    expect.objectContaining({ asset_id: assetId, reference_kind: 'draft', reference_id: scope.contentId }),
    expect.objectContaining({ asset_id: assetId, reference_kind: 'history', reference_id: after.history.at(-1).id }),
  ]));
}

test('confirmed capture Attach preserves native Step containers and exact prior attachment recovery preserves later removal', async () => {
  const scope = await setup('step-capture160-attach', 'Literal native instructions survive capture and Attach.');
  const captured = await confirmedAttachment(scope, '#287a92');
  const proposal = await reviewedAttachment(scope, captured.assetId, captured.captureOperationId);
  const before = await pins(scope), document = canonicalDocument(scope), block = nativeStep(scope);
  const identities = [block, block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(scope.connection.doc, scope.stepId)];
  const id = crypto.randomUUID(), path = attachmentPath(scope, id);
  const attached = await request(path, scope.actor.client, proposal);
  expect(attached.status).toBe(200); expect(attached.data.recovered).toBe(false);
  expect(attached.data.operation).toMatchObject({ operationId: id, stepId: scope.stepId, assetId: captured.assetId });
  await wait(() => nativeStep(scope).get('assetId') === captured.assetId, 'actual provider receives attachment');
  await scope.connection.ready();
  const expected = structuredClone(document), step = expected.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('Expected Step');
  step.assetId = captured.assetId; step.altText = proposal.altText; delete step.decorative;
  expect(canonicalDocument(scope)).toEqual(expected); expect(attached.data.draft).toEqual(expected);
  const currentIdentities = [nativeStep(scope), block.get('title'), block.get('altText'), block.get('annotations'), getDocumentBody(scope.connection.doc, scope.stepId)];
  currentIdentities.forEach((value, index) => expect(value).toBe(identities[index]));
  expect(JSON.stringify(expected)).toContain('Literal native instructions survive capture and Attach.');
  const after = await pins(scope); attachmentChanges(scope, before, after, captured.assetId);
  const asset = after.assets.find((row: { id: string }) => row.id === captured.assetId)!;
  expect(await readFile(join(storageRoot, asset.original_key))).toEqual(captured.bytes); await originalBytes(scope);

  // A later real semantic removal retires this capture target. Recovery of the
  // already committed 031 UUID must preserve that newer empty screenshot state.
  const review = await request(`/api/contents/${scope.contentId}/steps/${scope.stepId}/removal-review?generation=1`, scope.actor.client);
  expect(review.status).toBe(200);
  expect((await request(`/api/contents/${scope.contentId}/removal-operations/${crypto.randomUUID()}`, scope.actor.client,
    { generation: 1, stepId: scope.stepId, assetId: captured.assetId, baselineDigest: review.data.baselineDigest, confirmation: true })).status).toBe(200);
  await wait(() => nativeStep(scope).get('assetId') === null, 'actual provider receives later removal');
  await scope.connection.ready();
  const later = await pins(scope), laterDraft = canonicalDocument(scope);
  const query = `?generation=1&stepId=${scope.stepId}&proposalDigest=${hash(canonicalAttachmentProposal({ contentId: scope.contentId, ...proposal }))}`;
  const status = await request(path + query, scope.actor.client);
  expect(status.status).toBe(200); expect(status.data.operation).toEqual(attached.data.operation);
  expect(status.data.draft).toEqual(laterDraft);
  const replay = await request(path, scope.actor.client, proposal);
  expect(replay.status).toBe(200); expect(replay.data.recovered).toBe(true);
  expect(replay.data.operation).toEqual(attached.data.operation); expect(replay.data.draft).toEqual(laterDraft);
  expect((await bearer(operationPath(scope, captured.captureOperationId), scope.credential)).data.operation).toEqual(captured.operation);
  expect(await pins(scope)).toEqual(later); expect(canonicalDocument(scope)).toEqual(laterDraft); await originalBytes(scope);
});

test('own target away/back refuses capture-only review and new Attach while ordinary Library attachment remains independent', async () => {
  const scope = await setup('step-capture160-attach-stale', 'Preserved native body for Library attachment.');
  const captured = await confirmedAttachment(scope, '#ba6c24');
  const proposal = await reviewedAttachment(scope, captured.assetId, captured.captureOperationId);
  const baseline = await pins(scope), original = (nativeStep(scope).get('altText') as Y.Text).toString();
  editDraftLabel(scope.connection.doc, { type: 'step', id: scope.stepId, field: 'altText' }, 'Away from original capture target', {});
  await wait(async () => (await pins(scope)).draft.revision === baseline.draft.revision + 1, 'saved own target edit away');
  editDraftLabel(scope.connection.doc, { type: 'step', id: scope.stepId, field: 'altText' }, original, {});
  await wait(async () => (await pins(scope)).draft.revision === baseline.draft.revision + 2, 'saved own target edit back');
  await scope.connection.ready();
  const fresh = await prepare(scope); expect(fresh.baselineDigest).toBe(captured.target.baselineDigest);
  expect(BigInt(fresh.causalSequence)).toBeGreaterThan(BigInt(captured.target.causalSequence));
  const before = await pins(scope);
  const refusedReturn = await request(attachmentReturnPath(scope, captured.captureOperationId), scope.actor.client);
  expect(refusedReturn.status).toBe(409); expect(refusedReturn.data).not.toHaveProperty('attachmentAssetId');
  const refusedReview = await request(attachmentReviewPath(scope, captured.assetId, captured.captureOperationId), scope.actor.client);
  expect(refusedReview.status).toBe(409); expect(refusedReview.data).not.toHaveProperty('attachment');
  const refusedAttach = await request(attachmentPath(scope, crypto.randomUUID()), scope.actor.client, proposal);
  expect(refusedAttach.status).toBe(409); expect(refusedAttach.data).not.toHaveProperty('operation');
  expect(await pins(scope)).toEqual(before);
  const ordinary = await reviewedAttachment(scope, captured.assetId), previous = canonicalDocument(scope);
  const attached = await request(attachmentPath(scope, crypto.randomUUID()), scope.actor.client, ordinary);
  expect(attached.status).toBe(200); expect(attached.data.recovered).toBe(false);
  await wait(() => nativeStep(scope).get('assetId') === captured.assetId, 'ordinary Library attachment reaches native provider');
  await scope.connection.ready();
  const expected = structuredClone(previous), step = expected.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('Expected Step');
  step.assetId = captured.assetId; step.altText = ordinary.altText; delete step.decorative;
  expect(canonicalDocument(scope)).toEqual(expected);
  attachmentChanges(scope, before, await pins(scope), captured.assetId); await originalBytes(scope);
});


test('cookie screenshot return mapping is read-only, original actor scoped and unavailable after receipt tombstoning', async () => {
  const scope = await setup('step-capture160-return');
  const captured = await confirmedAttachment(scope, '#286eae');
  const peer = await fixture.signup('step-capture160-return-peer');
  const invitation = await fixture.invite(scope.actor.client, scope.organizationId);
  expect((await fixture.request(`/api/invitations/${invitation.token}/accept`, peer.client, {})).status).toBe(200);
  expect((await fixture.request(`/api/projects/${scope.projectId}/members`, scope.actor.client, { userId: peer.userId })).status).toBe(200);
  const before = await pins(scope), path = attachmentReturnPath(scope, captured.captureOperationId);
  const mapped = await request(path, scope.actor.client);
  expect(mapped.status).toBe(200);
  expect(mapped.data).toEqual({ attachmentAssetId: captured.assetId, captureOperationId: captured.captureOperationId });
  expect(mapped.headers.get('cache-control')).toBe('no-store');
  expect(mapped.headers.get('x-content-type-options')).toBe('nosniff');
  expect(mapped.headers.get('referrer-policy')).toBe('no-referrer');
  expect(await pins(scope)).toEqual(before);
  // Feed the returned identifiers into the real existing031 review, not a claimed asset from the page.
  const proposal = await reviewedAttachment(scope, mapped.data.attachmentAssetId, mapped.data.captureOperationId);
  expect(proposal.attachmentAssetId).toBe(captured.assetId);
  expect(proposal.captureOperationId).toBe(captured.captureOperationId);
  // The peer really has current access to the same empty Step, but cannot resolve another actor's UUID.
  const peerTarget = await request(`/api/contents/${scope.contentId}/steps/${scope.stepId}/screenshot-capture-target?generation=1&projectId=${scope.projectId}`, peer.client);
  expect(peerTarget.status).toBe(200);
  expect(peerTarget.data.target).toEqual(captured.target);
  const refusedPeer = await request(path, peer.client);
  expect(refusedPeer.status).toBe(409); expect(refusedPeer.data).not.toHaveProperty('attachmentAssetId');
  const denied = [
    [path.replace(`projectId=${scope.projectId}`, `projectId=${scope.organizationId}`), 404],
    [path.replace(`/steps/${scope.stepId}/`, `/steps/${scope.assetId}/`), 404],
    [path.replace(`/contents/${scope.contentId}/`, `/contents/${scope.organizationId}/`), 404],
    [path.replace('generation=1', 'generation=2'), 409],
    [attachmentReturnPath(scope, crypto.randomUUID()), 409],
    [path + '&attachmentAssetId=' + captured.assetId, 422],
    [path + '&generation=1', 422],
  ] as const;
  for (const [url, status] of denied) {
    const result = await request(url, scope.actor.client);
    expect(result.status).toBe(status); expect(result.data).not.toHaveProperty('attachmentAssetId');
  }
  expect((await request(path)).status).toBe(401);
  expect((await bearer(path, scope.credential)).status).toBe(401);
  expect((await request(path, scope.actor.client, {})).status).toBe(405);
  expect(await pins(scope)).toEqual(before);
  await originalBytes(scope);
  // This receipt creates no usage reference. Explicit unused-asset deletion must strip it,
  // and a Return lookup cannot resurrect the deleted asset or attachment target.
  const asset = (await fixture.db`SELECT revision FROM media_assets WHERE id=${captured.assetId}`)[0]!;
  expect((await request(`/api/projects/${scope.projectId}/media/${captured.assetId}/delete`, scope.actor.client, { revision: asset.revision })).status).toBe(200);
  const afterDelete = await pins(scope);
  const receipt = (await fixture.db`SELECT * FROM step_screenshot_capture_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${captured.captureOperationId}::uuid`)[0]!;
  expect(receipt.project_id).toBeNull(); expect(receipt.asset_id).toBeNull();
  const removed = await request(path, scope.actor.client);
  expect(removed.status).toBe(410); expect(removed.data).not.toHaveProperty('attachmentAssetId');
  expect(await pins(scope)).toEqual(afterDelete);
  expect((await fixture.db`SELECT * FROM step_screenshot_capture_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${captured.captureOperationId}::uuid`)[0]).toEqual(receipt);
  await originalBytes(scope);
});
