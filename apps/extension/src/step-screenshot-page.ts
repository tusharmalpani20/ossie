import { currentTab } from './capture-page';
import { pngByteSize } from './capture-storage';

type Snapshot = { href: string; viewport: { width: number; height: number }; scroll: { x: number; y: number } };
type TabIdentity = { id: number; windowId: number; url: string };
type SnapshotRead = {
  target: { tabId: number; frameIds: number[]; documentIds?: never }
    | { tabId: number; documentIds: string[]; frameIds?: never };
  world: 'ISOLATED'; func: () => Snapshot;
};
export type StepScreenshotPagePorts = Readonly<{
  currentTab: typeof currentTab;
  focusedTarget: (tabId: number, windowId: number) => Promise<TabIdentity>;
  executeScript: (request: SnapshotRead) => Promise<readonly { frameId: number; documentId?: string; result?: unknown }[]>;
  captureVisibleTab: (windowId: number, options: { format: 'png' }) => Promise<string>;
}>;
const failure = () => Error('The chosen page could not be captured.');

// Serialized into the isolated main frame. This reads no form values, cookies,
// page globals or text, and installs no collector, indicator or event listener.
function readSnapshot(): Snapshot {
  return { href: location.href, viewport: { width: innerWidth, height: innerHeight }, scroll: { x: scrollX, y: scrollY } };
}
async function focusedTarget(tabId: number, windowId: number): Promise<TabIdentity> {
  const [tab, window, active] = await Promise.all([
    chrome.tabs.get(tabId), chrome.windows.get(windowId), chrome.tabs.query({ active: true, windowId })
  ]);
  // Initial currentTab retains the existing native popup-startup allowance.
  // Actual pixels still require a focused original window, as workflow capture does.
  if (!window.focused || tab.id !== tabId || tab.windowId !== windowId || !tab.active
    || active.length !== 1 || active[0]?.id !== tabId || tab.status === 'loading'
    || tab.discarded || tab.pendingUrl || !tab.url) throw failure();
  return { id: tabId, windowId, url: tab.url };
}
function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw failure();
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length || !own.every(key => typeof key === 'string' && keys.includes(key))
    || !keys.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'))) throw failure();
  return value as Record<string, unknown>;
}
function snapshot(value: unknown, href: string): Snapshot {
  const root = object(value, ['href', 'viewport', 'scroll']);
  const viewport = object(root.viewport, ['width', 'height']), scroll = object(root.scroll, ['x', 'y']);
  if (root.href !== href || ![viewport.width, viewport.height].every(n => typeof n === 'number'
    && Number.isSafeInteger(n) && n >= 1 && n <= 32768)
    || ![scroll.x, scroll.y].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER)) throw failure();
  return { href, viewport: { width: viewport.width as number, height: viewport.height as number },
    scroll: { x: scroll.x as number, y: scroll.y as number } };
}
function mainResult(results: Awaited<ReturnType<StepScreenshotPagePorts['executeScript']>>, documentId?: string) {
  const result = results[0];
  if (results.length !== 1 || result?.frameId !== 0 || typeof result.documentId !== 'string'
    || !result.documentId || result.documentId.length > 128
    || documentId !== undefined && result.documentId !== documentId) throw failure();
  return result;
}
function same(a: Snapshot, b: Snapshot) {
  return a.href === b.href && a.viewport.width === b.viewport.width && a.viewport.height === b.viewport.height
    && a.scroll.x === b.scroll.x && a.scroll.y === b.scroll.y;
}

/** Explicit one-shot acquisition only; the broker owns sender, scope and recovery admission. */
export async function takeStepScreenshot(isCurrent: () => boolean, ports: StepScreenshotPagePorts = {
  currentTab, focusedTarget, executeScript: request => chrome.scripting.executeScript(request),
  captureVisibleTab: (windowId, options) => chrome.tabs.captureVisibleTab(windowId, options)
}): Promise<{ pngDataUrl: string; viewport: { width: number; height: number } }> {
  try {
    const current = () => { if (!isCurrent()) throw failure(); };
    current();
    const tab = await ports.currentTab(); current();
    const original = { id: tab.id, windowId: tab.windowId, url: tab.url };
    if (![original.id, original.windowId].every(n => Number.isSafeInteger(n) && n >= 0)
      || typeof original.url !== 'string' || original.url.length > 8192) throw failure();
    const url = new URL(original.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || url.hostname === 'chromewebstore.google.com'
      || url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore')) throw failure();
    const unchanged = async () => {
      current();
      const active = await ports.focusedTarget(original.id, original.windowId); current();
      if (active.id !== original.id || active.windowId !== original.windowId || active.url !== original.url) throw failure();
    };
    const first = mainResult(await ports.executeScript({ target: { tabId: original.id, frameIds: [0] }, world: 'ISOLATED', func: readSnapshot })); current();
    const initial = snapshot(first.result, original.url);
    await unchanged();
    const read = async () => {
      current();
      const result = mainResult(await ports.executeScript({ target: { tabId: original.id, documentIds: [first.documentId!] }, world: 'ISOLATED', func: readSnapshot }), first.documentId);
      current(); return snapshot(result.result, original.url);
    };
    const before = await read(); current();
    if (!same(initial, before)) throw failure();
    await unchanged(); current();
    const pngDataUrl = await ports.captureVisibleTab(original.windowId, { format: 'png' }); current();
    await unchanged();
    const after = await read(); current();
    await unchanged(); current();
    if (!same(before, after)) throw failure();
    // Reuse the actual recovery PNG signature/base64/6 MiB bounds. Full media
    // decoding and authoritative dimensions remain server responsibilities.
    pngByteSize(pngDataUrl);
    return { pngDataUrl, viewport: { ...before.viewport } };
  } catch { throw failure(); }
}
