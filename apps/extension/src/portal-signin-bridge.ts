export type ApprovalTabBinding = {
  tabId: number;
  /** UI return target only; never establishes sign-in or capture authority. */
  returnTabId?: number;
  returnWindowId?: number;
  origin: string;
  instanceId: string;
  codeChallenge: string;
  credentialDigest: string;
};
type CompletionSender = { id?: string; frameId?: number; url?: string; origin?: string; tab?: { id?: number } };
const proof = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const instance = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}
function ownValues(value: unknown, keys: string[]): value is Record<string, unknown> {
  return record(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key =>
    Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'));
}
function validBinding(binding: ApprovalTabBinding) {
  try {
    const url = new URL(binding.origin);
    return Number.isSafeInteger(binding.tabId) && binding.tabId >= 0 && url.origin === binding.origin
      && (url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      && instance.test(binding.instanceId) && proof.test(binding.codeChallenge) && /^[0-9a-f]{64}$/.test(binding.credentialDigest);
  } catch { return false; }
}

/** Only the tab opened for this exact pending request can complete its handoff. */
export function matchesApprovalTab(binding: ApprovalTabBinding, tabId: number, address: string): boolean {
  try {
    if (!validBinding(binding) || tabId !== binding.tabId) return false;
    const url = new URL(address);
    const params = { instanceId: binding.instanceId, codeChallenge: binding.codeChallenge,
      credentialDigest: binding.credentialDigest, handoff: 'automatic' };
    return url.origin === binding.origin && !url.username && !url.password && !url.hash
      && url.pathname === '/extension/connect' && [...url.searchParams.keys()].length === 4
      && Object.entries(params).every(([key, value]) => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === value);
  } catch { return false; }
}

/** This dedicated page action never grants access to the generic UI dispatcher. */
export function parsePortalCompletion(message: unknown, sender: CompletionSender, binding: ApprovalTabBinding, runtimeId: string): string | null {
  if (!ownValues(message, ['action', 'code']) || message.action !== 'completePortalSignIn'
    || typeof message.code !== 'string' || !proof.test(message.code)
    || !runtimeId || sender.id !== runtimeId || sender.frameId !== 0
    || sender.origin !== undefined && sender.origin !== binding.origin
    || typeof sender.url !== 'string' || !matchesApprovalTab(binding, sender.tab?.id ?? -1, sender.url)) return null;
  return message.code;
}

export function validPortalApproval(payload: unknown, binding: ApprovalTabBinding, now = Date.now()): string | null {
  if (!validBinding(binding) || !ownValues(payload, ['code', 'instanceId', 'codeChallenge', 'credentialDigest', 'expiresAt'])
    || typeof payload.code !== 'string' || !proof.test(payload.code)
    || payload.instanceId !== binding.instanceId || payload.codeChallenge !== binding.codeChallenge
    || payload.credentialDigest !== binding.credentialDigest || typeof payload.expiresAt !== 'string'
    || payload.expiresAt.length > 64 || !Number.isFinite(Date.parse(payload.expiresAt)) || Date.parse(payload.expiresAt) <= now) return null;
  return payload.code;
}

// Chrome serializes this function into the isolated main frame. Keep it
// self-contained: it cannot reference module helpers or worker-owned secrets.
function watchPortalApproval(expected: ApprovalTabBinding) {
  const host = window as Window & { __ossiePortalSignInWatcher?: {
    key: string; active: boolean; forwarded: boolean; stop: () => void;
  } };
  const key = JSON.stringify(expected);
  const previous = host.__ossiePortalSignInWatcher;
  // BFCache and SPA route returns can reuse the isolated world. Retirements
  // without a handoff may reattach; an attempted handoff must never auto-replay.
  if (previous?.key === key && (previous.active || previous.forwarded)) return;
  host.__ossiePortalSignInWatcher?.stop();
  let stopped = false;
  const proof = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
  function samePage() {
    try {
      const url = new URL(location.href);
      const params = { instanceId: expected.instanceId, codeChallenge: expected.codeChallenge,
        credentialDigest: expected.credentialDigest, handoff: 'automatic' };
      return url.origin === expected.origin && !url.username && !url.password && !url.hash
        && url.pathname === '/extension/connect' && [...url.searchParams.keys()].length === 4
        && Object.entries(params).every(([name, value]) => url.searchParams.getAll(name).length === 1 && url.searchParams.get(name) === value);
    } catch { return false; }
  }
  function stop() {
    stopped = true;
    watcher.active = false;
    observer.disconnect();
    window.removeEventListener('pagehide', stop);
  }
  function scan() {
    if (stopped) return;
    if (!samePage()) { stop(); return; }
    // Read only the dedicated confirmed-approval payload, never form values,
    // browser cookies or the surrounding page's DOM data.
    const nodes = document.querySelectorAll('script[type="application/json"][data-ossie-extension-approval]');
    if (nodes.length > 1) { stop(); return; }
    const text = nodes[0]?.textContent;
    if (!text || text.length > 4096) return;
    try {
      const value: unknown = JSON.parse(text);
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      const payload = value as Record<string, unknown>;
      const keys = ['code', 'instanceId', 'codeChallenge', 'credentialDigest', 'expiresAt'];
      if (Object.keys(payload).length !== keys.length || !keys.every(name => Object.hasOwn(payload, name))
        || typeof payload.code !== 'string' || !proof.test(payload.code)
        || payload.instanceId !== expected.instanceId || payload.codeChallenge !== expected.codeChallenge
        || payload.credentialDigest !== expected.credentialDigest || typeof payload.expiresAt !== 'string'
        || payload.expiresAt.length > 64 || !Number.isFinite(Date.parse(payload.expiresAt)) || Date.parse(payload.expiresAt) <= Date.now()) return;
      watcher.forwarded = true;
      stop();
      // Forward exactly once. The worker owns exchange/unknown-result recovery;
      // this page watcher must never retry an activation request itself.
      try { void chrome.runtime.sendMessage({ action: 'completePortalSignIn', code: payload.code }).catch(() => {}); }
      catch { /* The manual handoff remains available if the extension retired. */ }
    } catch { /* React may still be replacing an empty or incomplete payload. */ }
  }
  const observer = new MutationObserver(scan);
  const watcher = { key, active: true, forwarded: false, stop };
  host.__ossiePortalSignInWatcher = watcher;
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['data-ossie-extension-approval', 'type'] });
  window.addEventListener('pagehide', stop);
  // Login can take longer than a grant's five-minute validity. Observe only this
  // document until departure or handoff; validate each approved code's own expiry.
  scan();
}

export type PortalApprovalInjection = {
  target: { tabId: number; frameIds: number[] };
  world: 'ISOLATED';
  func: typeof watchPortalApproval;
  args: [ApprovalTabBinding];
};
type InjectionPorts = { executeScript: (request: PortalApprovalInjection) => Promise<readonly { frameId: number }[]> };

export async function injectPortalApprovalWatcher(binding: ApprovalTabBinding,
  ports: InjectionPorts = { executeScript: request => chrome.scripting.executeScript(request) }
): Promise<void> {
  if (!validBinding(binding)) throw Error('The sign-in approval tab could not be checked.');
  // Own the binding before yielding to native injection; no caller can retarget
  // an in-flight request by changing its stored object.
  const expected = { tabId: binding.tabId, origin: binding.origin, instanceId: binding.instanceId,
    codeChallenge: binding.codeChallenge, credentialDigest: binding.credentialDigest };
  const results = await ports.executeScript({ target: { tabId: expected.tabId, frameIds: [0] }, world: 'ISOLATED',
    func: watchPortalApproval, args: [expected] });
  if (results.length !== 1 || results[0]?.frameId !== 0) throw Error('The sign-in approval tab could not be checked.');
}
