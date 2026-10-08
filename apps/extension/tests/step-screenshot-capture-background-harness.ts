// Actual worker dispatch and controllers; native ports/HTTP are synthetic boundaries.
import assert from 'node:assert/strict';
import { validateStepScreenshotCaptureRecoveryRecord } from '../src/step-screenshot-capture-storage';
const scenario = Bun.argv[2], extensionId = 'a'.repeat(32), origin = 'https://fixture.example', credential = 'A'.repeat(43);
const id = (n: number) => String(n).padStart(26, '0');
const organization = { id: id(2), name: 'Organization', slug: 'org', role: 'member', internalTheme: 'ossie-pop' };
const project = { id: id(3), organizationId: id(2), name: 'Project', slug: 'project', role: 'member' };
const connection = { version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: { id: id(1), name: 'Member', email: 'member@example.test' }, credential,
  sessionExpiresAt: '2099-01-01T00:00:00.000Z', organization, project, handoff: null, signoutUnknown: false };
const target = { contentId: id(5), generation: 2, stepId: id(6), baselineDigest: 'a'.repeat(64), causalSequence: '7' };
const operationId = '12345678-1234-5678-90ab-1234567890ab';
const scope = { instanceId: id(4), origin, actorId: id(1), organizationId: id(2), projectId: id(3) };
const operation = { operationId, instanceId: id(4), origin, organizationId: id(2), projectId: id(3), target,
  assetId: id(7), duplicate: false, createdAt: '2026-10-08T00:00:00.000Z' };
const original = validateStepScreenshotCaptureRecoveryRecord({ version: 1, scope, target, operationId,
  recovery: { type: 'pending', pngDataUrl: 'data:image/png;base64,iVBORw0KGgo=' } });
const local: Record<string, unknown> = { 'ossie.connection': structuredClone(connection), 'ossie.step-screenshot-capture': original };
const session: Record<string, unknown> = {}; // Restart: no temporary preparation or native authority.
type Reply = { ok: boolean; data?: Record<string, unknown>; error?: string; status?: number };
type Sender = { id: string; url: string };
let listener!: (message: unknown, sender: Sender, respond: (reply: Reply) => void) => boolean;
let scripts = 0, pixels = 0; const requests: string[] = [], opened: string[] = [];
let releaseCleanup!: () => void, reachedCleanup!: () => void;
const cleanupHeld = new Promise<void>(resolve => { releaseCleanup = resolve; });
const cleanupEntered = new Promise<void>(resolve => { reachedCleanup = resolve; });
const adapter = (values: Record<string, unknown>) => ({ async setAccessLevel() {}, async get() { return structuredClone(values); },
  async set(value: Record<string, unknown>) { Object.assign(values, structuredClone(value)); }, async remove(key: string) {
    if (scenario === 'authority-transition' && values === session && key === 'ossie.capture-editor-preparation') {
      reachedCleanup(); await cleanupHeld;
    }
    delete values[key];
  } });
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: adapter(local), ...(scenario === 'no-session' ? {} : {session: adapter(session)}) },
  permissions: { async contains() { return true; } }, commands: { async getAll() { return []; } },
  tabs: { async create(value: {url: string}) { opened.push(value.url); }, async captureVisibleTab() { pixels++; throw Error('Recovery cannot acquire pixels'); } },
  scripting: { async executeScript() { scripts++; throw Error('Recovery cannot inject a page'); } },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener(fn: typeof listener) { listener = fn; } } },
};
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(String(input)); requests.push(url.pathname);
  assert.equal(url.origin, origin); assert.equal(options?.credentials, 'omit'); assert.equal(options?.redirect, 'error');
  if (url.pathname === '/.well-known/ossie') return Response.json({ instance: { id: id(4), origin }, protocol: { major: 1 } });
  assert.equal(new Headers(options?.headers).get('Authorization'), `Bearer ${credential}`);
  if (scenario === 'authority-transition' && url.pathname === '/api/extension/session/signout') return Response.json({});
  assert.equal(url.pathname, `/api/extension/projects/${id(3)}/step-screenshot-capture-operations/${operationId}`);
  assert.equal(options?.method, 'GET');
  if (scenario === 'scope-change') (local['ossie.connection'] as typeof connection).user.id = id(9);
  return Response.json({ operation });
}) as typeof fetch;
await import('../src/background');
const popup = { id: extensionId, url: `chrome-extension://${extensionId}/popup.html` };
function send(message: unknown, sender = popup) { return new Promise<Reply>(resolve => listener(message, sender, resolve)); }
for (const sender of [{ id: 'foreign', url: popup.url }, { id: extensionId, url: origin }])
  assert.equal((await send({action: 'captureStepScreenshotCheck', operationId}, sender)).ok, false);
for (const message of [{action: 'captureStepScreenshotCheck', operationId, target},
  {action: 'captureStepScreenshotTake', operationId: new String(operationId)},
  {action: 'captureStepScreenshotState', credential}]) assert.equal((await send(message)).status, 422);
assert.deepEqual(requests, []);
if (scenario === 'authority-transition') {
  const signout = send({action: 'signout'});
  await cleanupEntered;
  const during = await send({action: 'captureStepScreenshotState'});
  assert.equal(during.ok, false); assert.equal(during.status, 409);
  assert.deepEqual(requests, []); assert.deepEqual(local['ossie.step-screenshot-capture'], original);
  assert.equal(scripts, 0); assert.equal(pixels, 0);
  releaseCleanup(); assert.equal((await signout).ok, true);
  assert.deepEqual(local['ossie.step-screenshot-capture'], original);
  console.log(JSON.stringify({passed: true, scenario})); process.exit(0);
}
const state = await send({action: 'captureStepScreenshotState'});
assert.equal(state.ok, true); assert.equal(state.data?.phase, 'pending');
assert(!JSON.stringify(state).includes('pngDataUrl')); assert(!JSON.stringify(state).includes(credential));
const check = await send({action: 'captureStepScreenshotCheck', operationId});
if (scenario === 'scope-change') {
  // The transport withholds a late reply as an unknown outcome when private
  // authority changes; it does not expose private server or account diagnostics.
  assert.equal(check.ok, false); assert.equal(check.status, 0);
  assert.deepEqual(local['ossie.step-screenshot-capture'], original);
  assert.deepEqual(opened, []); assert.equal(scripts, 0); assert.equal(pixels, 0);
  assert(!JSON.stringify(check).includes(credential)); assert(!JSON.stringify(check).includes('pngDataUrl'));
  console.log(JSON.stringify({ passed: true, scenario }));
  process.exit(0);
}
assert.equal(check.ok, true); assert.equal(check.data?.phase, 'confirmed');
assert.deepEqual((local['ossie.step-screenshot-capture'] as {recovery: unknown}).recovery, {type: 'confirmed', operation});
assert(!JSON.stringify(check).includes('pngDataUrl'));
const result = await send({action: 'captureStepScreenshotReturn', operationId}, {id: extensionId, url: `chrome-extension://${extensionId}/sidepanel.html`});
assert.equal(result.ok, true);
assert.deepEqual(opened, [`${origin}/projects/${id(3)}?view=documents&contentId=${id(5)}&stepId=${id(6)}&captureOperationId=${operationId}`]);
assert.deepEqual(requests, [ '/.well-known/ossie', `/api/extension/projects/${id(3)}/step-screenshot-capture-operations/${operationId}`,
  '/.well-known/ossie', `/api/extension/projects/${id(3)}/step-screenshot-capture-operations/${operationId}`]);
const discarded = await send({action: 'captureStepScreenshotDiscard', operationId});
assert.equal(discarded.ok, true); assert.equal(discarded.data?.phase, 'empty');
assert.equal(local['ossie.step-screenshot-capture'], undefined);
assert.equal(scripts, 0); assert.equal(pixels, 0);
console.log(JSON.stringify({ passed: true, scenario }));
