import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import * as Y from 'yjs';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { commitContentLifecycle } from './content-lifecycle-mutations';
import type { Session } from './core';
import type { ContentLifecycleReview } from '@ossie/shared';

let http: ReturnType<typeof createHttpFixture>;
let storageRoot: string;
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
type TestConnection = { provider: HocuspocusProvider; readonly closeCode: number | null; close(): void };
const connections: TestConnection[] = [];
beforeAll(async () => {
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname))
    throw Error('Require the authorized local test database.');
  storageRoot = await mkdtemp('/tmp/ossie-lifecycle-media-087-');
  http = createHttpFixture({ storageRoot }, { schemaPrefix: 'ossie_lifecycle_http_087' });
  await http.setup();
  service = await createCollaboration(http.db, http.origin);
  const api = createApi(http.db, http.origin, { storageRoot }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(request, listener) { return request.headers.get('upgrade') ? service.adapter.handleUpgrade(request, listener) : api(request); } });
}, 20000);
afterAll(async () => {
  for (const connection of connections) connection.close();
  await service?.close();
  server?.stop(true);
  await http?.teardown();
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
  console.info('Closed lifecycle HTTP fixture:', JSON.stringify({ schema: http?.schema, storageRoot }));
});
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { origin: http.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function wait(check: () => boolean, label: string) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) { if (check()) return; await Bun.sleep(10); }
  throw Error(`Timed out: ${label}`);
}
function connect(id: string, client: Client): TestConnection {
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: http.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false });
  let closeCode: number | null = null;
  websocket.on('close', ({ event }: { event: CloseEvent }) => { closeCode = event.code; });
  provider.attach();
  const connection = { provider, get closeCode() { return closeCode; }, close() { provider.destroy(); websocket.destroy(); doc.destroy(); } };
  connections.push(connection);
  return connection;
}
async function scenario(kind: 'document' | 'demo', label: string) {
  const owner = await http.signup(label), org = await http.organization(owner.client, label);
  const project = await http.request(`/api/organizations/${org}/projects`, owner.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const created = await http.request(`/api/projects/${projectId}/contents`, owner.client,
    { operationId: crypto.randomUUID(), kind, title: `Private ${kind}`, summary: 'Retain original source.' });
  expect(created.status).toBe(201);
  return { owner, projectId, id: created.data.content.id as string, kind };
}
async function source(id: string) {
  return { draft: await http.db`SELECT to_jsonb(d) row FROM content_drafts d WHERE content_id=${id}`,
    history: await http.db`SELECT to_jsonb(h) row FROM content_history h WHERE content_id=${id} ORDER BY id`,
    metadata: await http.db`SELECT title,summary,generation,revision,creator_id,editor_id FROM contents WHERE id=${id}` };
}
const proposal = (review: ContentLifecycleReview) => ({ kind: review.content.kind, expectedGeneration: review.content.generation,
  expectedRevision: review.content.revision, expectedLifecycleRevision: review.content.lifecycleRevision });

async function capturedScenario(kind: 'document' | 'demo', label: string) {
  const owner = await http.signup(label), org = await http.organization(owner.client, label);
  const project = await http.request(`/api/organizations/${org}/projects`, owner.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const hash = (input: string, encoding: 'hex' | 'base64url') => createHash('sha256').update(input).digest(encoding);
  const instanceId = (await http.request('/.well-known/ossie')).data.instance.id;
  expect((await http.request('/api/extension/authorizations', owner.client,
    { instanceId, operationId: crypto.randomUUID(), code, codeChallenge: hash(verifier, 'base64url'), credentialDigest: hash(credential, 'hex') })).status).toBe(201);
  async function extension(path: string, body: object) {
    const response = await fetch(`${http.origin}/api/extension${path}`, { method: 'POST',
      headers: { authorization: `Bearer ${credential}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  expect((await extension('/session/exchange', { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  const started = await extension(`/projects/${projectId}/capture-sessions`, { operationId: crypto.randomUUID(), kind });
  expect(started.status).toBe(201);
  const sessionId = started.data.captureSession.id as string;
  const bytes = await sharp({ create: { width: 64, height: 48, channels: 4, background: 'purple' } }).png().toBuffer();
  const form = new FormData(); form.set('screenshot', new File([bytes], 'retained.png', { type: 'image/png' }));
  form.set('metadata', JSON.stringify({ instruction: 'Open workspace', pageTitle: 'Retained screenshot', sourceUrl: 'https://example.test/workspace',
    viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
  const action = await fetch(`${http.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,
    { method: 'POST', headers: { authorization: `Bearer ${credential}` }, body: form });
  expect(action.status).toBe(201);
  const saved = await action.json();
  const finished = await extension(`/capture-sessions/${sessionId}/finish`, { operationId: crypto.randomUUID(), revision: 2,
    destination: { type: 'new', kind }, title: `Retained ${kind}`, summary: 'Synthetic populated lifecycle source.',
    actions: [{ actionId: saved.action.id, instruction: 'Open workspace', altText: 'Purple workspace screenshot' }] });
  expect(finished.status).toBe(201);
  return { owner, projectId, id: finished.data.content.id as string, assetId: saved.asset.id as string, kind };
}

for (const kind of ['document', 'demo'] as const) test(`${kind}: populated Delete/Restore conserves original media and retained Draft/history claims`, async () => {
  const s = await capturedScenario(kind, `lifecycle-media-${kind}`), path = `/api/contents/${s.id}`;
  const pins = async () => ({
    source: await source(s.id),
    asset: await http.db`SELECT to_jsonb(m) row FROM media_assets m WHERE id=${s.assetId}`,
    references: await http.db`SELECT to_jsonb(r) row FROM media_references r WHERE asset_id=${s.assetId} ORDER BY reference_kind,reference_id`,
    files: await Promise.all((await http.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${s.assetId}`)
      .flatMap((row: { original_key: string; thumbnail_key: string }) => [row.original_key, row.thumbnail_key])
      .map(async (key: string) => createHash('sha256').update(Buffer.from(await Bun.file(`${storageRoot}/${key}`).arrayBuffer())).digest('hex'))),
  });
  const original = await pins();
  expect(original.references).toHaveLength(2);
  expect(original.asset[0].row.revision).toBe(1);
  const connection = connect(s.id, s.owner.client);
  await wait(() => connection.provider.isSynced && !connection.provider.hasUnsyncedChanges, 'populated provider sync');
  const review = await request(`${path}/lifecycle?kind=${kind}`, s.owner.client);
  expect(review.status).toBe(200);
  expect(review.data.dependencies).toMatchObject({ referencedMedia: 1, historyVersions: 1, publications: 0, links: 0 });
  const operationId = crypto.randomUUID(), endpoint = `${path}/lifecycle-delete-operations/${operationId}`;
  const deleted = await request(endpoint, s.owner.client,
    { ...proposal(review.data), confirmationTitle: review.data.content.title, dependencies: review.data.dependencies });
  expect(deleted.status).toBe(200);
  await wait(() => connection.closeCode !== null, 'populated deleted room retirement');
  expect(connection.closeCode).toBe(4004);
  expect((await request(path, s.owner.client)).status).toBe(404);
  expect(await pins()).toEqual(original);
  // Deletion retains protection; the Library does not grant removal of the asset.
  expect((await http.request(`/api/projects/${s.projectId}/media/${s.assetId}/delete`, s.owner.client, { revision: 1 })).status).toBe(409);
  const restored = await request(`${path}/lifecycle-restore-operations/${crypto.randomUUID()}`, s.owner.client, proposal(deleted.data.review));
  expect(restored.status).toBe(200);
  expect((await request(path, s.owner.client)).status).toBe(200);
  expect(await pins()).toEqual(original);
  const recovered = await request(`${endpoint}?kind=${kind}`, s.owner.client);
  expect(recovered.data.operation).toEqual(deleted.data.operation);
  expect(recovered.data.review.content.deletedAt).toBeNull();
  expect(await pins()).toEqual(original);
  const fresh = connect(s.id, s.owner.client);
  await wait(() => fresh.provider.isSynced && !fresh.provider.hasUnsyncedChanges, 'populated restored provider sync');
}, 20000);

for (const kind of ['document', 'demo'] as const) test(`${kind}: real Delete/Restore retires loaded room and preserves source with exact historical recovery`, async () => {
  const s = await scenario(kind, `lifecycle-${kind}`), path = `/api/contents/${s.id}`;
  const original = await source(s.id), connection = connect(s.id, s.owner.client);
  await wait(() => connection.provider.isSynced && !connection.provider.hasUnsyncedChanges, 'provider sync');
  const review = await request(`${path}/lifecycle?kind=${kind}`, s.owner.client);
  expect(review.status).toBe(200);
  const body = { ...proposal(review.data), confirmationTitle: review.data.content.title, dependencies: review.data.dependencies };
  const operationId = crypto.randomUUID(), deletePath = `${path}/lifecycle-delete-operations/${operationId}`;
  const projectRevision = (await http.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision;
  const deleted = await request(deletePath, s.owner.client, body);
  expect(deleted.status).toBe(200);
  expect(deleted.data.review.content.lifecycleRevision).toBe(2);
  expect(Date.parse(deleted.data.review.content.recoveryDeadline) - Date.parse(deleted.data.review.content.deletedAt)).toBe(720 * 3600000);
  await wait(() => connection.closeCode !== null, 'deleted room retirement');
  expect(connection.closeCode).toBe(4004);
  expect(await source(s.id)).toEqual(original);
  expect((await request(path, s.owner.client)).status).toBe(404);
  const recovered = await request(`${deletePath}?kind=${kind}`, s.owner.client);
  expect(recovered.status).toBe(200); expect(recovered.data.operation).toEqual(deleted.data.operation);
  expect((await request(deletePath, s.owner.client, body)).data.operation).toEqual(deleted.data.operation);
  const collection = await request(`/api/projects/${s.projectId}/deleted-contents?kind=${kind}&q=&sort=newest&page=1&pageSize=25`, s.owner.client);
  expect(collection.status).toBe(200); expect(collection.data.total).toBe(1);
  expect(collection.data.items[0].content.id).toBe(s.id);
  const restored = await request(`${path}/lifecycle-restore-operations/${crypto.randomUUID()}`, s.owner.client, proposal(deleted.data.review));
  expect(restored.status).toBe(200); expect(restored.data.review.content.deletedAt).toBeNull();
  expect(restored.data.review.content.lifecycleRevision).toBe(3);
  expect((await request(path, s.owner.client)).status).toBe(200);
  expect(await source(s.id)).toEqual(original);
  const historical = await request(`${deletePath}?kind=${kind}`, s.owner.client);
  expect(historical.data.operation).toEqual(deleted.data.operation);
  expect(historical.data.review.content.deletedAt).toBeNull();
  expect((await request(deletePath, s.owner.client, body)).data.review.content.deletedAt).toBeNull();
  expect((await http.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision).toBe(projectRevision + 2);
  expect((await http.db`SELECT count(*)::int n FROM content_lifecycle_operations WHERE content_id=${s.id}`)[0].n).toBe(2);
  expect((await http.db`SELECT operation FROM audit_events WHERE target_id=${s.id} ORDER BY id`).map((row: { operation: string }) => row.operation))
    .toEqual(['content.draft.created', `content.${kind}.deleted`, `content.${kind}.restored`]);
  const fresh = connect(s.id, s.owner.client);
  await wait(() => fresh.provider.isSynced && !fresh.provider.hasUnsyncedChanges, 'restored provider sync');
}, 20000);

async function durable(id: string, projectId: string) {
  return { source: await source(id), content: await http.db`SELECT to_jsonb(c) row FROM contents c WHERE id=${id}`,
    project: await http.db`SELECT revision,updated_at FROM projects WHERE id=${projectId}`,
    audit: await http.db`SELECT to_jsonb(a) row FROM audit_events a WHERE target_id=${id} ORDER BY id`,
    receipts: await http.db`SELECT to_jsonb(o) row FROM content_lifecycle_operations o WHERE content_id=${id} ORDER BY id` };
}
test('current management authority and exact title/version/UUID fences reject writes without partial persistence', async () => {
  const s = await scenario('document', 'lifecycle-fences'), path = `/api/contents/${s.id}`;
  const outsider = await http.signup('lifecycle-outsider'), member = await http.signup('lifecycle-member');
  const org = (await http.db`SELECT organization_id::text id FROM projects WHERE id=${s.projectId}`)[0].id;
  await http.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
  expect((await http.request(`/api/projects/${s.projectId}/members`, s.owner.client, { userId: member.userId })).status).toBe(200);
  expect((await request(path, member.client)).status).toBe(200);
  const review = (await request(`${path}/lifecycle?kind=document`, s.owner.client)).data;
  const body = { ...proposal(review), confirmationTitle: review.content.title, dependencies: review.dependencies };
  const before = await durable(s.id, s.projectId);
  for (const client of [outsider.client, member.client]) {
    expect((await request(`${path}/lifecycle?kind=document`, client)).status).toBe(404);
    expect((await request(`${path}/lifecycle-delete-operations/${crypto.randomUUID()}`, client, body)).status).toBe(404);
  }
  for (const [changed, status] of [
    [{ ...body, confirmationTitle: 'Wrong title' }, 422],
    [{ ...body, expectedRevision: 2 }, 409],
    [{ ...body, dependencies: { ...body.dependencies, historyVersions: 2 } }, 409],
  ] as const) {
    expect((await request(`${path}/lifecycle-delete-operations/${crypto.randomUUID()}`, s.owner.client, changed)).status).toBe(status);
    expect(await durable(s.id, s.projectId)).toEqual(before);
  }
  expect((await request(`${path}/lifecycle-restore-operations/${crypto.randomUUID()}`, s.owner.client, proposal(review))).status).toBe(409);
  expect(await durable(s.id, s.projectId)).toEqual(before);
  const uuid = crypto.randomUUID(), endpoint = `${path}/lifecycle-delete-operations/${uuid}`;
  const saved = await request(endpoint, s.owner.client, body); expect(saved.status).toBe(200);
  const after = await durable(s.id, s.projectId);
  expect((await request(endpoint, s.owner.client, { ...body, confirmationTitle: 'Changed intent' })).status).toBe(409);
  expect((await request(`${path}/lifecycle-restore-operations/${uuid}`, s.owner.client, proposal(saved.data.review))).status).toBe(409);
  expect((await request(`${endpoint}?kind=document`, outsider.client)).status).toBe(404);
  expect((await request(`${endpoint}?kind=document`, member.client)).status).toBe(404);
  expect((await request(path, member.client)).status).toBe(404);
  expect(await durable(s.id, s.projectId)).toEqual(after);
}, 20000);

test('Project Admins can delete and restore both content kinds, and lose recovery access on demotion', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const s = await scenario(kind, `admin-${kind}`), path = `/api/contents/${s.id}`;
    const { client, userId } = await http.signup(`manager-${kind}`);
    const [project] = await http.db`SELECT organization_id::text AS org FROM projects WHERE id=${s.projectId}`;
    await http.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${project.org},${userId},'member')`;
    await http.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role)
      VALUES(${s.projectId},${project.org},${userId},'admin')`;
    const review = (await request(`${path}/lifecycle?kind=${kind}`, client)).data;
    const saved = await request(`${path}/lifecycle-delete-operations/${crypto.randomUUID()}`, client,
      { ...proposal(review), confirmationTitle: review.content.title, dependencies: review.dependencies });
    expect(saved.status).toBe(200);
    const restore = () => request(`${path}/lifecycle-restore-operations/${crypto.randomUUID()}`, client, proposal(saved.data.review));
    await http.db`UPDATE project_memberships SET role='member' WHERE project_id=${s.projectId} AND user_id=${userId}`;
    expect((await restore()).status).toBe(404);
    await http.db`UPDATE project_memberships SET role='admin' WHERE project_id=${s.projectId} AND user_id=${userId}`;
    expect((await restore()).status).toBe(200);
    expect((await request(path, client)).status).toBe(200);
  }
}, 20000);

test('late owner failure rolls back lifecycle, Audit, receipt and Project revision together', async () => {
  const s = await scenario('demo', 'lifecycle-rollback');
  const review = (await request(`/api/contents/${s.id}/lifecycle?kind=demo`, s.owner.client)).data;
  const auth = (await http.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.owner.userId} AND kind='portal'`)[0] as Session;
  const before = await durable(s.id, s.projectId), failure = new Error('Owned test lease lost after writes.');
  let checks = 0;
  await expect(commitContentLifecycle(http.db, auth, s.id, crypto.randomUUID(), 'delete',
    { ...proposal(review), confirmationTitle: review.content.title, dependencies: review.dependencies },
    async () => { if (++checks === 2) throw failure; })).rejects.toBe(failure);
  expect(checks).toBe(2);
  expect(await durable(s.id, s.projectId)).toEqual(before);
}, 20000);
