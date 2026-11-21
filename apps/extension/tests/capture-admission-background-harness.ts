// Actual worker dispatch and controllers; native ports/HTTP are synthetic boundaries.
import assert from 'node:assert/strict';
import { validateStepScreenshotCaptureRecoveryRecord } from '../src/step-screenshot-capture-storage';
const scenario = Bun.argv[2], extensionId = 'a'.repeat(32), origin = 'https://fixture.example', credential = 'A'.repeat(43);
const id = (n: number) => String(n).padStart(26, '0');
const organization = { id: id(2), name: 'Organization', slug: 'org', role: 'member', internalTheme: 'ossie-pop' };
const project = { id: id(3), organizationId: id(2), name: 'Project', slug: 'project', role: 'member' };
const nextProject = { ...project, id: id(11), name: 'Other Project' };
const connection = { version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: { id: id(1), name: 'Member', email: 'member@example.test' }, credential,
  sessionExpiresAt: '2099-01-01T00:00:00.000Z', organization, project, handoff: null, signoutUnknown: false };
const target = { contentId: id(5), generation: 2, stepId: id(6), baselineDigest: 'a'.repeat(64), causalSequence: '7' };
const operationId = '12345678-1234-5678-90ab-1234567890ab';
const scope = { instanceId: id(4), origin, actorId: id(1), organizationId: id(2), projectId: id(3) };
const operation = { operationId, instanceId: id(4), origin, organizationId: id(2), projectId: id(3), target,
  assetId: id(7), duplicate: false, createdAt: '2026-10-08T00:00:00.000Z' };
const recovery = scenario === 'pending' ? { type: 'pending', pngDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
  : { type: 'confirmed', operation };
const original = validateStepScreenshotCaptureRecoveryRecord({ version: 1, scope, target, operationId, recovery });
const local: Record<string, unknown> = { 'ossie.connection': structuredClone(connection),
  'ossie.step-screenshot-capture': scenario === 'malformed' ? { ...original, unexpected: true } : original };
if (scenario === 'confirmed-workflow') local['ossie.capture'] = { version: 1,
  scope: { ...scope, kind: 'document', instanceLabel: 'Fixture', organizationName: 'Organization', projectName: 'Project' },
  createOperationId: '12345678-1234-5678-90ab-1234567890ac', serverReceipt: null, localState: 'paused',
  pendingAction: null, finish: null, saved: null, error: null };
const before = structuredClone(local['ossie.step-screenshot-capture']);
type Reply = { ok: boolean; data?: { status?: string }; error?: string; status?: number };
type Sender = { id: string; url: string };
let listener!: (message: unknown, sender: Sender, respond: (reply: Reply) => void) => boolean;
let scripts = 0, pixels = 0; const requests: string[] = [];
let admissionRead: (() => void) | undefined;
let selecting!: () => void, allowSelection!: () => void;
const selectionStarted = new Promise<void>(resolve => { selecting = resolve; });
const selectGate = new Promise<void>(resolve => { allowSelection = resolve; });
const tab = { id: 10, windowId: 20, url: 'https://recording.example/article', title: 'Article', active: true, status: 'complete' };
const snapshot = { href: tab.url, title: tab.title, viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 0 } };
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: { async setAccessLevel() {}, async get(key: string) {
    if (key === 'ossie.step-screenshot-capture') admissionRead?.();
    return structuredClone(local);
  },
    async set(value: Record<string, unknown>) { Object.assign(local, structuredClone(value)); }, async remove(key: string) { delete local[key]; } } },
  permissions: { async contains() { return true; } }, commands: { async getAll() { return []; } },
  tabs: { async query() { return [tab]; }, async get() { return tab; }, async captureVisibleTab() { pixels++; throw Error('Start must not acquire pixels'); } },
  windows: { async get() { return { id: 20, focused: true }; }, async getLastFocused() { return { id: 20, focused: true }; } },
  scripting: { async executeScript(request: { args: unknown[]; target: { frameIds?: number[] } }) {
    scripts++; assert.equal(scenario, 'confirmed');
    return [{ frameId: 0, documentId: 'original-document', result: request.args.length === 2 && !request.target.frameIds ? true : snapshot }];
  } },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener(fn: typeof listener) { listener = fn; } } },
};
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(String(input)); requests.push(url.pathname); assert.equal(scenario, 'confirmed');
  assert.equal(url.origin, origin); assert.equal(options?.credentials, 'omit'); assert.equal(options?.redirect, 'error');
  if (url.pathname === '/.well-known/ossie') return Response.json({ instance: { id: id(4), origin }, protocol: { major: 1 } });
  assert.equal(new Headers(options?.headers).get('Authorization'), `Bearer ${credential}`);
  if (url.pathname === '/api/extension/session') return Response.json({ session: { id: id(8), expiresAt: connection.sessionExpiresAt }, user: connection.user });
  if (url.pathname === '/api/extension/organizations') return Response.json({ items: [organization] });
  if (url.pathname === `/api/extension/organizations/${id(2)}`) return Response.json({ organization });
  if (url.pathname === `/api/extension/projects/${id(3)}`) return Response.json({ project });
  if (url.pathname === `/api/extension/projects/${id(11)}`) {
    selecting(); await selectGate; return Response.json({ project: nextProject });
  }
  assert.equal(url.pathname, `/api/extension/projects/${id(3)}/capture-sessions`);
  assert.equal(options?.method, 'POST'); const body = JSON.parse(String(options.body));
  assert.equal(body.kind, 'document'); assert.match(body.operationId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(Object.keys(body).sort(), ['kind', 'operationId']);
  return Response.json({ captureSession: { id: id(9), instanceId: id(4), origin, organizationId: id(2), projectId: id(3), kind: 'document',
    state: 'active', revision: 1, confirmedCount: 0, startedAt: '2026-10-08T00:00:00.000Z', updatedAt: '2026-10-08T00:00:00.000Z',
    recoveryDeadline: '2099-01-01T00:00:00.000Z', contentId: null, finishedAt: null } });
}) as typeof fetch;
await import('../src/background');
const popup = { id: extensionId, url: `chrome-extension://${extensionId}/popup.html` };
const sidePanel = { id: extensionId, url: `chrome-extension://${extensionId}/sidepanel.html` };
function dispatch(sender: Sender, message: Record<string, unknown>) { return new Promise<Reply>(resolve => listener(message, sender, resolve)); }
function start(sender: Sender, reviewedScope: unknown = scope) { return dispatch(sender, { action: 'captureStart', kind: 'document', reviewedScope }); }
for (const sender of [{ id: 'foreign', url: popup.url }, { id: extensionId, url: tab.url }]) assert.equal((await start(sender)).ok, false);
assert.equal(scripts, 0); assert.deepEqual(requests, []);
if (scenario === 'confirmed') {
  for (const key of ['instanceId', 'origin', 'actorId', 'organizationId', 'projectId'] as const) {
    const result = await start(sidePanel, { ...scope, [key]: key === 'origin' ? 'https://other.example' : id(11) });
    assert.equal(result.status, 409, `Reject the stale ${key} before starting capture`);
  }
  assert.equal((await start(sidePanel, null)).status, 409);
  assert.equal(scripts, 0); assert.deepEqual(requests, []); assert(!local['ossie.capture']);
  const selection = dispatch(popup, { action: 'selectDestination', organizationId: organization.id, projectId: nextProject.id });
  await selectionStarted;
  const admitted = new Promise<void>(resolve => { admissionRead = resolve; });
  const staleStart = start(sidePanel);
  // Selection from one surface is in flight when the other confirms its old dialog.
  await admitted;
  allowSelection();
  assert.equal((await selection).ok, true);
  assert.equal((await staleStart).status, 409);
  assert.equal((local['ossie.connection'] as typeof connection).project.id, nextProject.id);
  assert.equal(scripts, 0); assert(!local['ossie.capture']);
  assert(!requests.some(path => path.endsWith('/capture-sessions')));
  assert.equal((await dispatch(popup, { action: 'selectDestination', organizationId: organization.id, projectId: project.id })).ok, true);
  requests.length = 0;
}
const result = await start(popup);
if (scenario === 'confirmed') {
  assert.equal(result.ok, true); assert.equal(result.data?.status, 'recording'); assert.equal(scripts, 3);
  assert.deepEqual(requests, ['/api/extension/session', `/api/extension/organizations/${id(2)}`, `/api/extension/projects/${id(3)}`,
    '/.well-known/ossie', `/api/extension/projects/${id(3)}/capture-sessions`]);
  assert.equal((local['ossie.capture'] as { localState: string }).localState, 'recording');
} else {
  assert.equal(result.ok, false); assert.equal(scripts, 0); assert.deepEqual(requests, []);
  if (scenario === 'pending') assert.equal(result.status, 409);
  if (scenario === 'confirmed-workflow') assert.match(result.error ?? '', /Resolve the current capture/);
  assert(!JSON.stringify(result).includes(credential));
  // The other trusted surface shares the same worker admission and cannot bypass it.
  const panel = await start({ id: extensionId, url: `chrome-extension://${extensionId}/sidepanel.html` });
  assert.equal(panel.ok, false); assert.equal(scripts, 0); assert.deepEqual(requests, []);
  if (scenario === 'pending') assert.equal(panel.status, 409);
  if (scenario === 'confirmed-workflow') assert.match(panel.error ?? '', /Resolve the current capture/);
}
assert.equal(pixels, 0); assert.deepEqual(local['ossie.step-screenshot-capture'], before);
console.log(JSON.stringify({ passed: true, scenario }));
