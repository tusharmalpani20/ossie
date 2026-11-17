import { expect, test } from 'bun:test';
import { injectPortalApprovalWatcher, matchesApprovalTab, parsePortalCompletion, validPortalApproval,
  type ApprovalTabBinding, type PortalApprovalInjection } from '../src/portal-signin-bridge';

// Synthetic proof material only. Native Chrome and real approval/exchange remain
// separate integration acceptance; these tests exercise the admission boundary.
const binding: ApprovalTabBinding = { tabId: 7, origin: 'https://ossie.example', instanceId: '01K6M000000000000000000001',
  codeChallenge: 'A'.repeat(43), credentialDigest: 'a'.repeat(64) };
const url = `${binding.origin}/extension/connect?${new URLSearchParams({ instanceId: binding.instanceId,
  codeChallenge: binding.codeChallenge, credentialDigest: binding.credentialDigest, handoff: 'automatic' })}`;
const code = 'C'.repeat(42) + 'A';
const runtimeId = 'a'.repeat(32);
const sender = () => ({ id: runtimeId, frameId: 0, tab: { id: 7 }, url });
const receipt = () => ({ code, instanceId: binding.instanceId, codeChallenge: binding.codeChallenge,
  credentialDigest: binding.credentialDigest, expiresAt: new Date(Date.now() + 60_000).toISOString() });

test('only the exact opened approval tab and its original proof URL match', () => {
  expect(matchesApprovalTab(binding, 7, url)).toBe(true);
  expect(matchesApprovalTab(binding, 8, url)).toBe(false);
  for (const address of [url.replace('https://ossie.example', 'https://foreign.example'), url.replace('/extension/connect', '/other'),
    url.replace('handoff=automatic', 'handoff=manual'), url + '&handoff=automatic', url + '&instanceId=' + binding.instanceId,
    url + '#other', url.replace('https://', 'https://user:password@'), url.replace(binding.credentialDigest, 'b'.repeat(64)),
    url.replace(binding.codeChallenge, 'D'.repeat(43)), 'not a URL']) {
    expect(matchesApprovalTab(binding, 7, address)).toBe(false);
  }
});
test('completion cannot open the generic worker dispatcher to page senders', () => {
  const message = { action: 'completePortalSignIn', code };
  expect(parsePortalCompletion(message, sender(), binding, runtimeId) !== null).toBe(true);
  for (const rejected of [{ ...sender(), id: 'b'.repeat(32) }, { ...sender(), frameId: 1 }, { ...sender(), frameId: undefined },
    { ...sender(), tab: { id: 9 } }, { ...sender(), tab: undefined }, { ...sender(), url: binding.origin + '/' },
    { ...sender(), origin: 'https://foreign.example' }]) {
    expect(parsePortalCompletion(message, rejected, binding, runtimeId)).toBeNull();
  }
  for (const rejected of [null, [], { action: 'exchange', code }, { action: 'completePortalSignIn', code: 'invalid' },
    { ...message, origin: binding.origin }, Object.create(message), { ...message, code: 'B'.repeat(43) }]) {
    expect(parsePortalCompletion(rejected, sender(), binding, runtimeId)).toBeNull();
  }
  const getter = Object.defineProperty({ action: 'completePortalSignIn' }, 'code', { enumerable: true, get() { throw Error('getter ran'); } });
  expect(parsePortalCompletion(getter, sender(), binding, runtimeId)).toBeNull();
});
test('ready payload must have canonical code, exact proof binding and a future expiry', () => {
  const value = receipt();
  expect(validPortalApproval(value, binding) !== null).toBe(true);
  for (const rejected of [{ ...value, code: 'B'.repeat(43) }, { ...value, instanceId: '01K6M000000000000000000002' },
    { ...value, credentialDigest: 'b'.repeat(64) }, { ...value, codeChallenge: 'E'.repeat(43) },
    { ...value, expiresAt: new Date(Date.now() - 1).toISOString() }, { ...value, expiresAt: 'invalid' },
    { ...value, credential: 'unexpected' }, Object.create(value), []]) expect(validPortalApproval(rejected, binding)).toBeNull();
});

function fixture() {
  const originals = new Map(['window', 'document', 'location', 'MutationObserver', 'chrome', 'Date'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let nodes: { textContent: string }[] = [];
  let scan = () => {};
  const timers = new Map<number, { callback: () => void; at: number }>();
  const ActualDate = Date;
  let now = Date.now();
  class Clock extends ActualDate { static now() { return now; } }
  const events = new EventTarget();
  let disconnected = false, sends = 0, timerId = 0, rejectReply = false;
  const window = Object.assign(events, {
    setTimeout: (callback: () => void, duration: number) => { const id = ++timerId; timers.set(id, { callback, at: now + duration }); return id; },
    clearTimeout: (id: number) => { timers.delete(id); },
  });
  const location = { href: url };
  const document = { documentElement: {}, querySelectorAll: (selector: string) => {
    expect(selector).toBe('script[type="application/json"][data-ossie-extension-approval]'); return nodes;
  } };
  const Observer = class {
    constructor(callback: () => void) { scan = callback; }
    observe() { disconnected = false; }
    disconnect() { disconnected = true; }
  };
  const chrome = { runtime: { sendMessage: async (message: unknown) => {
    // Disconnect synchronously before the operation crosses the worker boundary.
    expect(disconnected).toBe(true); expect(timers.size).toBe(0);
    expect(parsePortalCompletion(message, sender(), binding, runtimeId) !== null).toBe(true); sends++;
    if (rejectReply) throw Error('Synthetic lost worker reply');
    return { ok: true };
  } } };
  for (const [key, value] of Object.entries({ window, document, location, MutationObserver: Observer, chrome, Date: Clock }))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const requests: PortalApprovalInjection[] = [];
  const executeScript = async (request: PortalApprovalInjection) => {
    requests.push(request);
    // Recompile exactly as Chrome serialization does: no module closure is kept.
    const injected = new Function(`return (${request.func.toString()})`)() as typeof request.func;
    injected(request.args[0]);
    return [{ frameId: 0 }];
  };
  return {
    inject: () => injectPortalApprovalWatcher(binding, { executeScript }), requests, location,
    nodes: (values: unknown[]) => { nodes = values.map(value => ({ textContent: JSON.stringify(value) })); },
    scan: () => scan(), sent: () => sends, disconnected: () => disconnected,
    rejectReply: () => { rejectReply = true; },
    advance: (duration: number) => { now += duration; for (const [id, timer] of [...timers]) {
      if (timer.at <= now) { timers.delete(id); timer.callback(); }
    } },
    hide: () => events.dispatchEvent(new Event('pagehide')),
    restore: () => { events.dispatchEvent(new Event('pagehide')); for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    } },
  };
}

test('isolated observer waits for a ready payload, forwards once and stops before sending', async () => {
  const f = fixture();
  try {
    await f.inject();
    expect(f.requests[0]?.target).toEqual({ tabId: 7, frameIds: [0] });
    expect(f.requests[0]?.world).toBe('ISOLATED');
    expect(f.sent()).toBe(0);
    f.nodes([{ ...receipt(), expiresAt: 'invalid' }]); f.scan(); expect(f.sent()).toBe(0);
    f.nodes([receipt()]); f.scan(); expect(f.sent()).toBe(1);
    f.scan(); await f.inject(); f.scan(); expect(f.sent()).toBe(1);
  } finally { f.restore(); }
});
test('immediate ready payload and duplicate payload elements are handled without guessing', async () => {
  for (const duplicate of [false, true]) {
    const f = fixture();
    try {
      f.nodes(duplicate ? [receipt(), receipt()] : [receipt()]); await f.inject();
      expect(f.sent()).toBe(duplicate ? 0 : 1);
      expect(f.disconnected()).toBe(true);
    } finally { f.restore(); }
  }
});
test('page departure and a changed URL retire the observer before late payloads', async () => {
  for (const retire of ['pagehide', 'navigation'] as const) {
    const f = fixture();
    try {
      await f.inject();
      if (retire === 'pagehide') f.hide();
      else { f.location.href = binding.origin + '/'; f.scan(); }
      f.nodes([receipt()]); f.scan();
      expect(f.sent()).toBe(0); expect(f.disconnected()).toBe(true);
    } finally { f.restore(); }
  }
});

test('same-document recovery rearms a stopped watcher after pagehide or route return', async () => {
  for (const reason of ['pagehide', 'route'] as const) {
    const f = fixture();
    try {
      await f.inject();
      if (reason === 'pagehide') f.hide();
      else { f.location.href = binding.origin + '/'; f.scan(); f.location.href = url; }
      expect(f.disconnected()).toBe(true);
      await f.inject();
      f.nodes([receipt()]); f.scan();
      expect(f.sent()).toBe(1);
      await f.inject(); f.scan(); expect(f.sent()).toBe(1);
    } finally { f.restore(); }
  }
});
test('a forwarded handoff never automatically resends even when its worker reply is lost', async () => {
  const f = fixture();
  try {
    f.rejectReply();
    f.nodes([receipt()]); await f.inject();
    expect(f.sent()).toBe(1);
    // A page restored or reinjected after an uncertain exchange must leave
    // recovery to the worker, rather than posting another activation request.
    f.hide(); await f.inject(); f.scan();
    expect(f.sent()).toBe(1);
  } finally { f.restore(); }
});

test('a delayed browser approval can return a fresh code after more than five minutes', async () => {
  const f = fixture();
  try {
    const expired = receipt();
    await f.inject();
    // Waiting on sign-in does not start a grant: its server expiry begins only
    // after explicit approval. An old code must still remain unusable.
    f.advance(300_001);
    f.nodes([expired]); f.scan(); expect(f.sent()).toBe(0);
    f.nodes([receipt()]); f.scan(); expect(f.sent()).toBe(1);
    f.advance(300_001); await f.inject(); f.scan(); expect(f.sent()).toBe(1);
  } finally { f.restore(); }
});
