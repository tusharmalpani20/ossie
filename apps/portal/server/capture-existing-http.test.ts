import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider';
import { decodeDraft, type Draft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';

let root: string, fixture: ReturnType<typeof createHttpFixture>;
let incomingFinish: Request | null = null;
let incomingStart: Request | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
async function openService() {
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot: root });
  const api = createApi(fixture.db, fixture.origin, { storageRoot: root }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(req, listener) {
      if (/\/capture-sessions\/[^/]+\/finish$/.test(new URL(req.url).pathname) && req.method === 'POST') incomingFinish = req;
      if (/\/projects\/[^/]+\/capture-sessions$/.test(new URL(req.url).pathname) && req.method === 'POST') incomingStart = req;
      return new URL(req.url).pathname.startsWith('/api/collaboration/')
        ? service.adapter.handleUpgrade(req, listener) : api(req);
    } });
}
beforeAll(async () => {
  root = await mkdtemp('/tmp/ossie-capture-http-088-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_capture_http' });
  await fixture.setup(); await openService();
});
afterAll(async () => {
  try { await service?.close(); }
  finally {
    server?.stop(true);
    try { await fixture?.teardown(); }
    finally { if (root) await rm(root, { recursive: true, force: true }); }
  }
  console.info('Closed capture room fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function waitFor(check: () => boolean, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) { if (check()) return; await Bun.sleep(10); }
  throw new Error(`Timed out: ${label}`);
}
function connect(client: Client, id: string) {
  let disposing = false, prematureCloses = 0;
  const closed = () => { if (!disposing) prematureCloses++; };
  class AuthSocket extends Socket {
    constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
  }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false, onClose: closed });
  const doc = new Y.Doc(), notices: { payload: unknown; unitCount: number }[] = [];
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false, onClose: closed,
    onStateless({ payload }) { notices.push({ payload: JSON.parse(payload), unitCount: units(canonical(doc)).length }); } });
  provider.attach();
  return { doc, provider, notices, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authenticated room sync'); },
    assertConnected() {
      expect(websocket.status).toBe(WebSocketStatus.Connected); expect(provider.isSynced).toBe(true);
      expect(provider.isAuthenticated).toBe(true); expect(provider.hasUnsyncedChanges).toBe(false); expect(prematureCloses).toBe(0);
    },
    async close() {
      disposing = true;
      console.info('Intentional capture test provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
      provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20);
    } };
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${server.url.origin}/api/extension${path}`, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function upload(sessionId: string, credential: string, count: number) {
  const actions: { actionId: string; instruction: string; altText: string }[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await sharp({ create: { width: 32 + index, height: 24 + index, channels: 4, background: index ? 'orange' : 'purple' } }).png().toBuffer();
    const form = new FormData();
    form.set('screenshot', new File([bytes], 'synthetic.png', { type: 'image/png' }));
    form.set('metadata', JSON.stringify({ instruction: `Synthetic step ${index + 1}`, pageTitle: 'Synthetic page',
      sourceUrl: 'https://example.test/workflow', viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 },
      target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
    const response = await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,
      { method: 'POST', headers: { Authorization: `Bearer ${credential}` }, body: form });
    expect(response.status).toBe(201);
    const saved = await response.json();
    actions.push({ actionId: saved.action.id, instruction: `Reviewed step ${index + 1}`, altText: `Screenshot ${index + 1}` });
  }
  const current = await extension(`/capture-sessions/${sessionId}`, credential);
  expect(current.status).toBe(200);
  return { revision: current.data.captureSession.revision as number, actions };
}
async function setup(kind: 'document' | 'demo', suffix: string) {
  const label = `capture-room-${kind}-${suffix}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const peer = await fixture.signup(`${label}-peer`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id as string;
  expect((await fixture.request('/api/extension/authorizations', actor.client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  const original = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind });
  expect(original.status).toBe(201); const originalId = original.data.captureSession.id as string;
  const originalActions = await upload(originalId, credential, 1);
  const created = await extension(`/capture-sessions/${originalId}/finish`, credential, { operationId: crypto.randomUUID(), ...originalActions,
    destination: { type: 'new', kind }, title: `Original ${kind}`, summary: 'Retained original summary' });
  expect(created.status).toBe(201); const id = created.data.content.id as string;
  const detail = await fixture.request(`/api/contents/${id}`, actor.client); expect(detail.status).toBe(200);
  const draft = detail.data.draft as Draft;
  const destination = draft.kind === 'document'
    ? { type: 'existing' as const, kind: 'document' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { sectionId: draft.sections[0]!.id, previousBlockId: draft.sections[0]!.blocks[0]!.id, nextBlockId: null } }
    : { type: 'existing' as const, kind: 'demo' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { chapterId: draft.chapters[0]!.id, previousScreenId: draft.chapters[0]!.screens[0]!.id, nextScreenId: null } };
  const startOperationId = crypto.randomUUID();
  const started = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: startOperationId, destination });
  expect(started.status).toBe(201);
  expect(started.data.captureSession.destination).toEqual(destination);
  const sessionId = started.data.captureSession.id as string, actions = await upload(sessionId, credential, 2);
  const proposal = { operationId: crypto.randomUUID(), ...actions, destination };
  return { actor, peer, id, projectId, draft, credential, instanceId, sessionId, startOperationId, destination, proposal };

}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
function units(draft: Draft) { return draft.kind === 'document' ? draft.sections.flatMap(section => section.blocks)
  : draft.chapters.flatMap(chapter => chapter.screens); }
async function durable(id: string) {
  const rows = await fixture.db`SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`;
  return { revision: rows[0].revision as number, state: new Uint8Array(rows[0].encoded_state) };
}
async function counts(id: string) {
  return { history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length,
    audit: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length,
    receipts: (await fixture.db`SELECT operation_id FROM capture_batch_operations WHERE content_id=${id}`).length };
}

for (const kind of ['document', 'demo'] as const) test(`${kind}: real existing Start/Finish HTTP preserves original scope and delivers one private batch`, async () => {
  const s = await setup(kind, 'loaded'), actor = connect(s.actor.client, s.id), peer = connect(s.peer.client, s.id);
  try {
    await actor.ready(); await peer.ready();
    const startRecovered = await extension(`/projects/${s.projectId}/capture-sessions`, s.credential,
      { operationId: s.startOperationId, destination: s.destination });
    expect(startRecovered.status).toBe(200); expect(startRecovered.data.recovered).toBe(true);
    expect(startRecovered.data.captureSession.id).toBe(s.sessionId);
    const original = await extension(`/projects/${s.projectId}/capture-operations/${s.startOperationId}`, s.credential);
    expect(original.status).toBe(200); expect(original.data.captureSession.destination).toEqual(s.destination);
    const before = await counts(s.id);
    const finished = await extension(`/capture-sessions/${s.sessionId}/finish`, s.credential, s.proposal);
    expect(finished.status).toBe(201); expect(finished.data.content.id).toBe(s.id); expect(finished.data.content.revision).toBe(2);
    expect(finished.data.captureSession.contentId).toBe(s.id);
    expect(Object.keys(finished.data).sort()).toEqual(['captureSession', 'content']);
    expect(JSON.stringify(finished.data).length).toBeLessThan(16384);
    expect(Object.hasOwn(finished.data, 'update')).toBe(false);
    await waitFor(() => units(canonical(actor.doc)).length === 3 && units(canonical(peer.doc)).length === 3, 'real HTTP batch fanout');
    await waitFor(() => actor.notices.length === 1, 'actor batch notice');
    expect(peer.notices).toEqual([]); expect(actor.notices[0]!.unitCount).toBe(3);
    expect(canonical(actor.doc)).toEqual(canonical(peer.doc));
    expect(units(canonical(actor.doc))[0]).toEqual(units(s.draft)[0]);
    expect(canonical(actor.doc).title).toBe(s.draft.title); expect(canonical(actor.doc).summary).toBe(s.draft.summary);
    const after = await counts(s.id); expect(after.history).toBe(before.history + 1);
    expect(decodeDraft((await durable(s.id)).state)).toEqual(canonical(actor.doc));
    const exact = await extension(`/capture-sessions/${s.sessionId}/finish`, s.credential, s.proposal);
    expect(exact.status).toBe(200); expect(exact.data.recovered).toBe(true); expect(Object.keys(exact.data).sort()).toEqual(['captureSession', 'content', 'recovered']);
    expect(exact.data.captureSession).toEqual(finished.data.captureSession);
    expect(await counts(s.id)).toEqual(after); expect(actor.notices).toHaveLength(1);
    const status = await extension(`/capture-sessions/${s.sessionId}/finish-operations/${s.proposal.operationId}`, s.credential);
    expect(status.status).toBe(200); expect(status.data.content.id).toBe(s.id); expect(status.data.captureSession.id).toBe(s.sessionId);
    const changed = await extension(`/capture-sessions/${s.sessionId}/finish`, s.credential,
      { ...s.proposal, actions: [{ ...s.proposal.actions[0], instruction: 'Changed UUID proposal' }, s.proposal.actions[1]] });
    expect(changed.status).toBe(409); expect(await counts(s.id)).toEqual(after);
    actor.assertConnected(); peer.assertConnected();
  } finally { await actor.close(); await peer.close(); }
}, 30000);

async function secondLogin(client: Client, instanceId: string) {
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  expect((await fixture.request('/api/extension/authorizations', client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
for (const kind of ['document', 'demo'] as const) test(`${kind}: streamed existing Finish excludes false absence across another extension login`, async () => {
  const s = await setup(kind, 'stream'), credential = await secondLogin(s.actor.client, s.instanceId), abort = new AbortController();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  incomingFinish = null;
  const body = new ReadableStream<Uint8Array>({ start(controller) { stream = controller; controller.enqueue(new TextEncoder().encode('{')); } });
  const pending = fetch(`${server.url.origin}/api/extension/capture-sessions/${s.sessionId}/finish`, {
    method: 'POST', headers: { Authorization: `Bearer ${s.credential}`, 'Content-Type': 'application/json' }, body, signal: abort.signal });
  try {
    // A consumed prefix proves the actual incoming HTTP request is past admission
    // and waiting for its body, before the exact Check starts under another login.
    await waitFor(() => !!incomingFinish?.bodyUsed, 'existing Finish consumes streamed prefix');
    let checked = false;
    const status = extension(`/capture-sessions/${s.sessionId}/finish-operations/${s.proposal.operationId}`, credential)
      .then(value => { checked = true; return value; });
    await Bun.sleep(30); expect(checked).toBe(false);
    stream.enqueue(new TextEncoder().encode(JSON.stringify(s.proposal).slice(1))); stream.close();
    const finished = await pending;
    expect(finished.status).toBe(201); expect((await finished.json()).content.id).toBe(s.id);
    const recovered = await status;
    expect(recovered.status).toBe(200); expect(recovered.data.content.id).toBe(s.id);
    expect(Object.keys(recovered.data).sort()).toEqual(['captureSession', 'content']);
    expect((await durable(s.id)).revision).toBe(2);
    expect((await fixture.db`SELECT operation_id FROM capture_finish_operations WHERE session_id=${s.sessionId}`).length).toBe(1);
  } finally { abort.abort(); await pending.catch(() => {}); }
}, 20000);

test('aborted streamed existing Finish releases admission without committing and exact Check can confirm absence', async () => {
  const s = await setup('document', 'aborted'), credential = await secondLogin(s.actor.client, s.instanceId), abort = new AbortController();
  incomingFinish = null;
  const before = await counts(s.id), original = await durable(s.id);
  const pending = fetch(`${server.url.origin}/api/extension/capture-sessions/${s.sessionId}/finish`, {
    method: 'POST', headers: { Authorization: `Bearer ${s.credential}`, 'Content-Type': 'application/json' },
    body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); } }), signal: abort.signal,
  }).catch(error => error);
  try {
    await waitFor(() => !!incomingFinish?.bodyUsed, 'aborted Finish consumes prefix');
    const status = extension(`/capture-sessions/${s.sessionId}/finish-operations/${s.proposal.operationId}`, credential);
    abort.abort(); await pending;
    const checked = await status;
    expect(checked.status).toBe(200); expect(checked.data).toEqual({ content: null });
    expect(await counts(s.id)).toEqual(before); expect(await durable(s.id)).toEqual(original);
    expect((await extension(`/capture-sessions/${s.sessionId}`, credential)).data.captureSession.state).toBe('active');
  } finally { abort.abort(); await pending; }
}, 20000);

for (const kind of ['document', 'demo'] as const) test(`${kind}: incomplete service refuses existing Start, Finish and status without fallback or write`, async () => {
  const s = await setup(kind, 'unavailable'), before = await counts(s.id), original = await durable(s.id);
  for (const [path, body] of [
    [`/projects/${s.projectId}/capture-sessions`, { operationId: crypto.randomUUID(), destination: s.destination }],
    [`/capture-sessions/${s.sessionId}/finish`, s.proposal],
    [`/capture-sessions/${s.sessionId}/finish-operations/${s.proposal.operationId}`, undefined],
  ] as const) {
    // The independent fixture listener mounts createApi without collaboration.
    const response = await fetch(`${fixture.origin}/api/extension${path}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${s.credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    expect(response.status).toBe(503); expect((await response.json()).error).toContain('temporarily unavailable');
  }
  expect(await counts(s.id)).toEqual(before); expect(await durable(s.id)).toEqual(original);
  expect((await extension(`/capture-sessions/${s.sessionId}`, s.credential)).data.captureSession.state).toBe('active');
}, 20000);

for (const kind of ['document', 'demo'] as const) test(`${kind}: streamed existing Start reserves actor/Project admission before exact status from another login`, async () => {
  const s = await setup(kind, 'start-stream'), credential = await secondLogin(s.actor.client, s.instanceId), operationId = crypto.randomUUID();
  const proposal = { operationId, destination: s.destination }, abort = new AbortController();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  incomingStart = null;
  const pending = fetch(`${server.url.origin}/api/extension/projects/${s.projectId}/capture-sessions`, {
    method: 'POST', headers: { Authorization: `Bearer ${s.credential}`, 'Content-Type': 'application/json' }, signal: abort.signal,
    body: new ReadableStream<Uint8Array>({ start(controller) { stream = controller; controller.enqueue(new TextEncoder().encode('{')); } }),
  });
  try {
    await waitFor(() => !!incomingStart?.bodyUsed, 'Start consumes streamed prefix');
    let checked = false;
    const status = extension(`/projects/${s.projectId}/capture-operations/${operationId}`, credential).then(value => { checked = true; return value; });
    await Bun.sleep(30); expect(checked).toBe(false);
    stream.enqueue(new TextEncoder().encode(JSON.stringify(proposal).slice(1))); stream.close();
    const saved = await pending; expect(saved.status).toBe(201);
    const receipt = await saved.json();
    const recovered = await status; expect(recovered.status).toBe(200);
    expect(recovered.data.captureSession.id).toBe(receipt.captureSession.id);
    expect(recovered.data.captureSession.destination).toEqual(s.destination);
    expect((await fixture.db`SELECT operation_id FROM capture_create_operations WHERE operation_id=${operationId} AND actor_id=${s.actor.userId}`).length).toBe(1);
    expect((await durable(s.id)).revision).toBe(1);
  } finally { abort.abort(); await pending.catch(() => {}); }
}, 20000);

test('invalid or aborted streamed existing Start releases admission and exact status confirms no creation', async () => {
  const s = await setup('document', 'start-interrupted'), credential = await secondLogin(s.actor.client, s.instanceId);
  for (const failure of ['invalid', 'aborted'] as const) {
    const operationId = crypto.randomUUID(), abort = new AbortController();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    incomingStart = null;
    const pending = fetch(`${server.url.origin}/api/extension/projects/${s.projectId}/capture-sessions`, {
      method: 'POST', headers: { Authorization: `Bearer ${s.credential}`, 'Content-Type': 'application/json' }, signal: abort.signal,
      body: new ReadableStream<Uint8Array>({ start(controller) { stream = controller; controller.enqueue(new TextEncoder().encode('{')); } }),
    }).catch(error => error);
    try {
      await waitFor(() => !!incomingStart?.bodyUsed, 'interrupted Start consumes prefix');
      const status = extension(`/projects/${s.projectId}/capture-operations/${operationId}`, credential);
      if (failure === 'aborted') abort.abort(); else { stream.enqueue(new TextEncoder().encode('invalid')); stream.close(); }
      const rejected = await pending;
      if (failure === 'invalid') expect(rejected.status).toBe(400);
      const checked = await status; expect(checked.status).toBe(200); expect(checked.data).toEqual({ captureSession: null });
      expect((await fixture.db`SELECT operation_id FROM capture_create_operations WHERE operation_id=${operationId} AND actor_id=${s.actor.userId}`).length).toBe(0);
      expect((await durable(s.id)).revision).toBe(1);
    } finally { abort.abort(); await pending; }
  }
}, 20000);
