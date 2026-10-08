// Real worker orchestration, synthetic Chrome access and HTTP responses. No native grant is claimed.
import assert from 'node:assert/strict';
const scenario = Bun.argv[2], extensionId = 'a'.repeat(32), credential = 'A'.repeat(43);
const id = (n: number) => String(n).padStart(26, '0');
const origin = 'https://fixture.example', popup = `chrome-extension://${extensionId}/popup.html`;
const organization = { id: id(2), name: 'Organization', slug: 'org', role: 'member', internalTheme: 'ossie-pop' };
const project = { id: id(3), organizationId: id(2), name: 'Project', slug: 'project', role: 'member' };
const connection = { version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: { id: id(1), name: 'Member', email: 'member@example.test' }, credential,
  sessionExpiresAt: '2099-01-01T00:00:00.000Z', organization, project, handoff: null, signoutUnknown: false };
let local: Record<string, unknown> = { 'ossie.connection': connection }, session: Record<string, unknown> = {};
const kind = scenario === 'demo' ? 'demo' : 'document';
const hint = { version: 1, origin, projectId: project.id, destination: { type: 'existing', kind, contentId: id(5),
  expectedGeneration: 2, expectedRevision: 7, placement: kind === 'document'
    ? { sectionId: id(6), previousBlockId: null, nextBlockId: null }
    : { chapterId: id(6), previousScreenId: null, nextScreenId: null } } };
const review = { content: { id: id(5), projectId: project.id, kind, title: 'Content', generation: 2, revision: 7 },
  gap: { kind, parent: { id: id(6), title: 'Parent', position: 1 }, position: 1, previous: null, next: null } };
const url = `${origin}/projects/${project.id}?view=${kind === 'document' ? 'documents' : 'demos'}&contentId=${id(5)}`;
const tab = { id: 10, windowId: 20, url, title: 'Document', active: true, status: 'complete' };
type Reply = { ok: boolean; data?: unknown; error?: string; status?: number };
let listener!: (message: unknown, sender: { id: string; url: string }, respond: (value: Reply) => void) => boolean;
let scripts = 0, trusted = 0; const requests: string[] = [];
let entered!: () => void, release!: () => void;
const nativeStarted = new Promise<void>(resolve => { entered = resolve; });
const sessionAdapter = { async setAccessLevel(value: unknown) { assert.deepEqual(value, { accessLevel: 'TRUSTED_CONTEXTS' }); trusted++;
    if (scenario === 'setup-retry' && trusted === 1) throw Error(`private setup diagnostic ${credential}`); },
  async get() { return structuredClone(session); }, async set(value: Record<string, unknown>) { Object.assign(session, structuredClone(value)); },
  async remove(key: string) { delete session[key]; } };
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: { async setAccessLevel() {}, async get() { return structuredClone(local); },
    async set(value: Record<string, unknown>) { Object.assign(local, structuredClone(value)); } },
    ...(scenario === 'unsupported' ? {} : { session: sessionAdapter }) },
  permissions: { async contains() { return true; } },
  tabs: { async query() { return [tab]; }, async get() { return tab; } },
  windows: { async get() { return { id: 20, focused: true }; } },
  scripting: { async executeScript(request: { target: unknown; world: string }) {
    assert.equal(request.world, 'ISOLATED'); scripts++;
    assert.deepEqual(request.target, scripts % 2 ? { tabId: 10, frameIds: [0] } : { tabId: 10, documentIds: ['original-document'] });
    if (scenario === 'stalled-clear' && scripts === 1) { entered(); await new Promise<void>(resolve => { release = resolve; }); }
    return [{ frameId: 0, documentId: 'original-document', result: { href: url, text: JSON.stringify(hint) } }];
  } },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener(fn: typeof listener) { listener = fn; } } },
};
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const target = new URL(String(input)); requests.push(target.pathname);
  assert.equal(target.origin, origin); assert.equal(new Headers(options?.headers).get('Authorization'), `Bearer ${credential}`);
  if (target.pathname.endsWith('/session/signout')) { assert.equal(options?.method, 'POST'); return Response.json({}); }
  assert.equal(target.pathname, `/api/extension/projects/${project.id}/capture-destinations/${id(5)}/review`);
  assert.equal(target.searchParams.get('kind'), kind);
  assert.equal(target.searchParams.get('parentId'), id(6));
  assert.equal(options?.method, 'GET'); assert.equal(options?.credentials, 'omit'); assert.equal(options?.body, undefined);
  if (scenario === 'late-credential') (local['ossie.connection'] as typeof connection).credential = 'B'.repeat(43);
  return Response.json(scenario === 'stale' ? { ...review, content: { ...review.content, revision: 8 } } : review);
}) as typeof fetch;
await import('../src/background');
function dispatch(action: string, extra = {}, sender = { id: extensionId, url: popup }) {
  return new Promise<Reply>(resolve => listener({ action, ...extra }, sender, resolve));
}
if (scenario === 'setup-retry') {
  const failed = await dispatch('captureEditorPrepare'); assert.equal(failed.ok, false);
  assert(!JSON.stringify(failed).includes(credential)); assert(!JSON.stringify(failed).includes('private setup diagnostic'));
  assert.deepEqual(session, {});
  assert.deepEqual(await dispatch('captureEditorPrepare'), { ok: true, data: { hint, review } });
  assert.equal(trusted, 2); assert.equal(scripts, 4);
} else if (scenario === 'stalled-clear') {
  const preparing = dispatch('captureEditorPrepare'); await nativeStarted;
  try {
    const timeout = Bun.sleep(100).then(() => ({ ok: false, error: 'Clear waited for native completion' }));
    assert.deepEqual(await Promise.race([dispatch('captureEditorClear'), timeout]), { ok: true, data: null });
    assert.equal((await dispatch('signout')).ok, true);
  } finally { release(); }
  assert.equal((await preparing).ok, false); assert.deepEqual(session, {});
  assert.deepEqual(requests, ['/api/extension/session/signout']);
} else if (scenario === 'sender') {
  for (const sender of [{ id: extensionId, url }, { id: 'foreign', url: popup }]) assert.equal((await dispatch('captureEditorPrepare', {}, sender)).ok, false);
  assert.equal(scripts, 0); assert.equal(trusted, 0); assert.equal(requests.length, 0);
} else if (scenario === 'arguments') {
  const reply = await dispatch('captureEditorPrepare', { hint }); assert.equal(reply.ok, false); assert.equal(reply.status, 422);
  assert.equal(scripts, 0); assert.equal(trusted, 0);
} else if (scenario === 'unsupported') {
  assert.equal((await dispatch('captureEditorPrepare')).ok, false);
  assert.equal((await dispatch('captureEditorReview')).ok, false);
  assert.deepEqual(await dispatch('captureEditorClear'), { ok: true, data: null });
  assert.equal((await dispatch('state')).ok, true);
} else if (scenario === 'stale' || scenario === 'late-credential') {
  const reply = await dispatch('captureEditorPrepare'); assert.equal(reply.ok, false); assert.equal(reply.data, undefined);
  assert(!JSON.stringify(reply).includes(credential)); assert.deepEqual(session, {});
} else {
  assert.deepEqual(await dispatch('captureEditorPrepare'), { ok: true, data: { hint, review } });
  assert.equal(trusted, 1); assert.equal(scripts, 2);
  assert(!JSON.stringify(session).includes(credential)); assert.equal(Object.keys(session).length, 1);
  if (scenario === 'demo') tab.url = 'https://recording.example/target';
  assert.deepEqual(await dispatch('captureEditorReview'), { ok: true, data: { hint, review } }); assert.equal(scripts, 2);
  assert.equal(requests.length, 2);
  if (scenario === 'signout') { assert.equal((await dispatch('signout')).ok, true); assert.deepEqual(session, {}); }
  else { assert.deepEqual(await dispatch('captureEditorClear'), { ok: true, data: null }); assert.deepEqual(session, {});
    assert.deepEqual(await dispatch('captureEditorReview'), { ok: true, data: null }); assert.equal(requests.length, 2); }
}
console.log(JSON.stringify({ passed: true, scenario }));
