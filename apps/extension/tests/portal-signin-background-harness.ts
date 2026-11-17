// Exercise the real worker dispatcher with synthetic Chrome and HTTP boundaries.
// Do not print the generated handoff proofs, candidate credential or one-time code.
import assert from 'node:assert/strict';

const scenario = Bun.argv[2], extensionId = 'a'.repeat(32);
const id = (value: number) => String(value).padStart(26, '0');
const origin = 'https://fixture.example', popup = `chrome-extension://${extensionId}/popup.html`;
const code = 'A'.repeat(43), bindingKey = 'ossie.portalSignInTab';
type Handoff = { verifier: string; credential: string; challenge: string; credentialDigest: string; exchangeUnknown: boolean };
type Connection = { version: 1; instance: { id: string; origin: string; label: string; protocolMajor: 1; capture: boolean };
  user: null | { id: string; name: string; email: string }; credential: string | null;
  sessionExpiresAt: string | null; organization: null; project: null; handoff: Handoff | null; signoutUnknown: boolean };
type Sender = { id: string; url: string; origin?: string; frameId?: number; tab?: { id: number } };
type Reply = { ok: boolean; data?: unknown; error?: string; status?: number };
const initial: Connection = { version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: null, credential: null, sessionExpiresAt: null, organization: null, project: null, handoff: null, signoutUnknown: false };
let local: Record<string, unknown> = { 'ossie.connection': initial }, session: Record<string, unknown> = {};
const connection = () => local['ossie.connection'] as Connection;
let listener!: (message: unknown, sender: Sender, respond: (reply: Reply) => void) => boolean;
let removed!: (tabId: number) => void;
let updated!: (tabId: number, change: { url?: string; status?: string }, tab?: { id: number; url: string }) => void;
let nextTab = 10, scripts = 0, activated = false, expectedCredential = '', expectedVerifier = '';
let injectionFailures = scenario === 'retry-on-complete' ? 1 : 0;
const tabs: { id: number; url: string; windowId?: number }[] = [], requests: string[] = [];
const returnActions: string[] = [];
const originalTab = { id: 7, windowId: 3, url: 'https://original.example/work' };
let activeTab = originalTab;
let exchangeFinished = false, returnAttempts = 0, approvalChecks = 0;
const receipt = { session: { id: id(5), expiresAt: '2099-01-01T00:00:00.000Z' },
  user: { id: id(1), name: 'Fixture member', email: 'member@example.test' } };
const sessionAdapter = {
  async setAccessLevel(value: unknown) { assert.deepEqual(value, { accessLevel: 'TRUSTED_CONTEXTS' }); },
  async get() { return structuredClone(session); },
  async set(value: Record<string, unknown>) { Object.assign(session, structuredClone(value)); },
  async remove(keys: string | string[]) { for (const key of Array.isArray(keys) ? keys : [keys]) delete session[key]; },
};
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: { async setAccessLevel() {}, async get() { return structuredClone(local); },
    async set(value: Record<string, unknown>) { Object.assign(local, structuredClone(value)); } }, session: sessionAdapter },
  permissions: { async contains() { return true; } },
  tabs: {
    async query() { if (scenario === 'source-query-failed') throw Error('Synthetic source unavailable'); return [structuredClone(activeTab)]; },
    async get(tabId: number) {
      if (tabId === originalTab.id) {
        if (scenario === 'source-closed') throw Error('Synthetic source closed');
        return { ...originalTab, url: scenario === 'source-navigated' ? 'https://original.example/next' : originalTab.url };
      }
      const tab = tabs.find(tab => tab.id === tabId);
      if (!tab) throw Error('Synthetic missing tab');
      approvalChecks++;
      return { ...tab, url: exchangeFinished && (scenario === 'approval-navigated' || scenario === 'approval-navigated-during-return' && approvalChecks > 1) ? origin + '/projects' : tab.url };
    },
    async update(tabId: number, value: { active?: boolean }) {
      returnAttempts++; assert(exchangeFinished); assert.equal(tabId, originalTab.id); assert.deepEqual(value, { active: true });
      if (scenario === 'source-focus-failed') throw Error('Synthetic focus failed');
      returnActions.push('activate-original'); return structuredClone(originalTab);
    },
    async remove(tabId: number) {
      assert(exchangeFinished); assert.equal(tabId, tabs[tabs.length - 1]!.id);
      if (scenario === 'approval-close-failed') throw Error('Synthetic close failed');
      returnActions.push('close-approval');
    },
    async create({ url }: { url: string }) { const tab = { id: nextTab++, windowId: 3, url }; tabs.push(tab); activeTab = tab; return tab; },
    onUpdated: { addListener(fn: typeof updated) { updated = fn; } }, onRemoved: { addListener(fn: typeof removed) { removed = fn; } } },
  windows: { async update(windowId: number, value: { focused?: boolean }) {
    assert(exchangeFinished); assert.equal(windowId, originalTab.windowId); assert.deepEqual(value, { focused: true });
    if (scenario === 'window-focus-failed') throw Error('Synthetic window focus failed');
    returnActions.push('focus-original-window'); return { id: windowId };
  } },
  scripting: { async executeScript(request: { target: { tabId: number; frameIds: number[] }; world: string }) {
    assert.equal(request.world, 'ISOLATED');
    assert.deepEqual(request.target.frameIds, [0]);
    assert(tabs.some(tab => tab.id === request.target.tabId)); scripts++;
    if (injectionFailures > 0) { injectionFailures--; throw Error('Synthetic approval document not ready'); }
    return [{ frameId: 0 }];
  } },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener(fn: typeof listener) { listener = fn; } } },
};
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(String(input));
  assert.equal(url.origin, origin);
  assert.equal(options?.credentials, 'omit');
  requests.push(`${options?.method} ${url.pathname}`);
  if (url.pathname === '/api/extension/session/exchange') {
    assert.equal(options?.method, 'POST');
    const body = JSON.parse(String(options?.body));
    assert(body.instanceId === initial.instance.id && body.code === code);
    assert(body.codeVerifier === expectedVerifier && body.credential === expectedCredential);
    assert.equal(new Headers(options?.headers).get('authorization'), null);
    if (['unapproved', 'revoked', 'expired'].includes(scenario)) return Response.json({ error: 'This code is unavailable.' }, { status: 410 });
    activated = true; exchangeFinished = true;
    if (scenario === 'uncertain-recovery') throw Error('Synthetic lost activation response');
    return Response.json(receipt);
  }
  assert.equal(url.pathname, '/api/extension/session');
  assert.equal(options?.method, 'GET');
  assert(activated && new Headers(options?.headers).get('authorization') === `Bearer ${expectedCredential}`);
  return Response.json(receipt);
}) as typeof fetch;

function dispatch(action: string, extra: Record<string, unknown> = {}, sender: Sender = { id: extensionId, url: popup }) {
  return new Promise<Reply>(resolve => listener({ action, ...extra }, sender, resolve));
}
function sender(tab = tabs[tabs.length - 1]!): Sender {
  return { id: extensionId, frameId: 0, origin, url: tab.url, tab: { id: tab.id } };
}
function noActivation() {
  assert.equal(requests.length, 0);
  assert.equal(connection().credential, null);
  assert.equal(connection().user, null);
}
let stage = 'worker initialization';
try {
  await import('../src/background');
  stage = 'start sign-in';
  assert.equal((await dispatch('startSignIn')).ok, true);
  assert.equal(tabs.length, 1); assert.equal(scripts, 1);
  const url = new URL(tabs[0]!.url);
  assert.equal(url.origin, origin); assert.equal(url.pathname, '/extension/connect');
  assert.equal(url.searchParams.get('handoff'), 'automatic');
  assert.equal([...url.searchParams.keys()].length, 4);
  assert.equal(Object.keys(session).filter(key => key === bindingKey).length, 1);
  const handoff = connection().handoff!;
  expectedCredential = handoff.credential; expectedVerifier = handoff.verifier;
  assert(!url.href.includes(expectedCredential) && !url.href.includes(expectedVerifier));
  noActivation();
  stage = scenario;
  if (scenario === 'return-target-is-approval') (session[bindingKey] as { returnTabId: number }).returnTabId = tabs[0]!.id;
  let source = sender(), extra: Record<string, unknown> = { code };
  if (scenario === 'wrong-tab') source = { ...source, tab: { id: 999 } };
  if (scenario === 'wrong-origin') source = { ...source, url: source.url.replace(origin, 'https://other.example'), origin: 'https://other.example' };
  if (scenario === 'opaque-origin') source = { ...source, origin: 'null' };
  if (scenario === 'wrong-runtime') source = { ...source, id: 'another-extension' };
  if (scenario === 'wrong-frame') source = { ...source, frameId: 1 };
  if (scenario === 'wrong-proof') {
    const wrong = new URL(source.url); wrong.searchParams.set('credentialDigest', 'b'.repeat(64));
    source = { ...source, url: wrong.href };
  }
  if (scenario === 'arguments') extra = { code, actionOverride: 'signout' };
  if (['wrong-tab', 'wrong-origin', 'opaque-origin', 'wrong-runtime', 'wrong-frame', 'wrong-proof', 'arguments'].includes(scenario)) {
    assert.equal((await dispatch('completePortalSignIn', extra, source)).ok, false); noActivation();
  } else if (scenario === 'generic-page-actions') {
    for (const action of ['state', 'signout', 'exchange', 'selectDestination']) {
      assert.equal((await dispatch(action, { code }, source)).ok, false);
    }
    noActivation();
  } else if (scenario === 'cancelled' || scenario === 'browser-restart' || scenario === 'removed-tab') {
    if (scenario === 'cancelled') assert.equal((await dispatch('cancelSignIn')).ok, true);
    else if (scenario === 'removed-tab') removed(source.tab!.id);
    else session = {};
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, false);
    noActivation(); assert.equal(session[bindingKey], undefined);
  } else if (scenario === 'superseded-tab') {
    assert.equal((await dispatch('startSignIn')).ok, true);
    assert.equal(tabs.length, 2);
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, false); noActivation();
    assert.equal((await dispatch('completePortalSignIn', { code }, sender())).ok, true);
    assert.equal(requests.length, 1); assert.equal(session[bindingKey], undefined);
  } else if (['unapproved', 'revoked', 'expired'].includes(scenario)) {
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, false);
    assert.equal(connection().credential, null); assert.equal(connection().user, null);
    assert.equal(connection().handoff?.exchangeUnknown, false); assert.equal(requests.length, 1);
  } else if (scenario === 'uncertain-recovery') {
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, false);
    assert.equal(connection().handoff?.exchangeUnknown, true); assert.equal(connection().credential, null);
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, true);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange', 'GET /api/extension/session']);
    assert(connection().credential === expectedCredential); assert.equal(connection().handoff, null);
    assert.equal(session[bindingKey], undefined);
  } else if (scenario === 'retry-on-complete') {
    // The immediate injection can race initial navigation. Completion must
    // retry the bound main frame, rather than strand the pending approval.
    updated(source.tab!.id, { status: 'complete' }, tabs[0]);
    await dispatch('state');
    assert.equal(scripts, 2); noActivation();
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, true);
    assert(connection().credential === expectedCredential);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange']);
  } else if (scenario === 'unrelated-tab-updates') {
    updated(999, { status: 'complete' }, { id: 999, url: source.url });
    updated(source.tab!.id, { url: 'https://foreign.example/extension/connect' }, tabs[0]);
    updated(source.tab!.id, { status: 'complete' }, { ...tabs[0]!, url: origin + '/other' });
    updated(source.tab!.id, { status: 'complete' });
    await dispatch('state');
    assert.equal(scripts, 1); noActivation();
    updated(source.tab!.id, { url: source.url }, tabs[0]);
    await dispatch('state');
    assert.equal(scripts, 2); noActivation();
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, true);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange']);
  } else if (scenario === 'worker-restart') {
    // New background-module evaluation represents a fresh worker listener and
    // queue; browser-owned local/session storage and the approval tab survive.
    const previousListener = listener, savedBinding = structuredClone(session[bindingKey]);
    await import('../src/background?portal-signin-worker-restart');
    assert.notEqual(listener, previousListener);
    assert.deepEqual(session[bindingKey], savedBinding);
    assert.equal(tabs.length, 1); assert.equal(scripts, 1); noActivation();
    assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, true);
    assert(connection().credential === expectedCredential); assert.equal(connection().handoff, null);
    assert.equal(session[bindingKey], undefined);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange']);
  } else if (scenario === 'manual-fallback') {
    assert.equal((await dispatch('exchange', { code })).ok, true);
    assert(connection().credential === expectedCredential); assert.equal(connection().handoff, null);
    assert.equal(connection().user?.id, receipt.user.id); assert.equal(session[bindingKey], undefined);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange']);
  } else {
    assert.deepEqual(await dispatch('completePortalSignIn', { code }, source), { ok: true, data: { accepted: true } });
    assert(connection().credential === expectedCredential); assert.equal(connection().handoff, null);
    assert.equal(connection().user?.id, receipt.user.id); assert.equal(session[bindingKey], undefined);
    if (scenario === 'duplicate') assert.equal((await dispatch('completePortalSignIn', { code }, source)).ok, false);
    assert.deepEqual(requests, ['POST /api/extension/session/exchange']);
  }
  if (['valid', 'duplicate', 'worker-restart', 'retry-on-complete', 'source-navigated', 'superseded-tab', 'uncertain-recovery'].includes(scenario)) {
    assert.deepEqual(returnActions, ['activate-original', 'focus-original-window', 'close-approval']);
  } else if (['source-closed', 'source-query-failed', 'approval-navigated', 'source-focus-failed'].includes(scenario)) assert.deepEqual(returnActions, []);
  else if (scenario === 'approval-navigated-during-return') assert.deepEqual(returnActions, ['activate-original', 'focus-original-window']);
  else if (scenario === 'return-target-is-approval') assert.deepEqual(returnActions, []);
  else if (scenario === 'window-focus-failed') assert.deepEqual(returnActions, ['activate-original']);
  else if (scenario === 'approval-close-failed') assert.deepEqual(returnActions, ['activate-original', 'focus-original-window']);
  if (!activated) assert.equal(returnAttempts, 0);
  console.log(JSON.stringify({ passed: true, scenario }));
} catch {
  // A failing subprocess must never include secret-bearing assert values/stack.
  process.stderr.write(`Portal sign-in scenario failed at ${stage}.\n`);
  process.exitCode = 1;
}
