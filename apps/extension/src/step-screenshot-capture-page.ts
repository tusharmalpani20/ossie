import { parseStepScreenshotCaptureHint, type StepScreenshotCaptureHint, type StepScreenshotCaptureScope } from '@ossie/shared';
import { currentTab } from './capture-page';
import { normalizeInstanceOrigin } from './instance-origin';

type StepPageRead = {
  target: { tabId: number; frameIds: number[]; documentIds?: never }
    | { tabId: number; documentIds: string[]; frameIds?: never };
  world: 'ISOLATED';
  func: () => { href: string; text: string | null };
};
export type StepScreenshotCapturePagePorts = {
  currentTab: typeof currentTab;
  executeScript: (request: StepPageRead) => Promise<readonly {
    frameId: number; documentId?: string; result?: unknown;
  }[]>;
};
const ids = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const failure = () => Error('The current editor could not be checked.');

// Chrome serializes this function into the isolated main frame. It must remain
// self-contained and read-only: no application globals, collectors or page writes.
function readInertHint() {
  const nodes = document.querySelectorAll('script[type="application/json"][data-ossie-step-screenshot-capture-hint]');
  if (nodes.length > 1) throw Error('The current editor could not be checked.');
  const text = nodes.length ? nodes[0]!.textContent : null;
  if (text !== null && text.length > 4096) throw Error('The current editor could not be checked.');
  return { href: location.href, text };
}
function editorContent(url: string, scope: { origin: string; projectId: string }) {
  const page = new URL(url);
  const contentId = page.searchParams.get('contentId');
  const view = page.searchParams.get('view');
  if (page.origin !== scope.origin || page.username || page.password
    || page.pathname !== `/projects/${scope.projectId}`
    || page.searchParams.getAll('view').length !== 1 || view !== 'documents'
    || page.searchParams.getAll('contentId').length !== 1 || !contentId || !ids.test(contentId)) throw failure();
  const selectors = page.searchParams.getAll('stepId');
  if (selectors.length > 1 || selectors.length === 1 && !ids.test(selectors[0]!)) throw failure();
  return { contentId, stepId: selectors[0] };
}
function payload(value: unknown, url: string): { href: string; text: string | null } {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw failure();
  const keys = Reflect.ownKeys(value);
  if (keys.length !== 2 || !keys.every(key => key === 'href' || key === 'text')
    || !['href', 'text'].every(key => { const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value'); })) throw failure();
  const read = value as { href: unknown; text: unknown };
  if (read.href !== url || !(read.text === null || typeof read.text === 'string' && read.text.length <= 4096)) throw failure();
  return { href: url, text: read.text };
}
function mainResult(results: Awaited<ReturnType<StepScreenshotCapturePagePorts['executeScript']>>, documentId?: string) {
  const result = results[0];
  if (results.length !== 1 || result?.frameId !== 0 || typeof result.documentId !== 'string'
    || !result.documentId || result.documentId.length > 128
    || documentId !== undefined && result.documentId !== documentId) throw failure();
  return result;
}

function ownScope(value: StepScreenshotCaptureScope): StepScreenshotCaptureScope {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw failure();
  const required = ['origin', 'projectId', 'actorUserId', 'organizationId'];
  const keys = Reflect.ownKeys(value);
  if (keys.length < 4 || keys.length > 5 || keys.some(key => typeof key !== 'string' || ![...required, 'contentId'].includes(key))) throw failure();
  const copy: Record<string, string> = {};
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value') || typeof descriptor.value !== 'string') throw failure();
    copy[key as string] = descriptor.value;
  }
  if (required.some(key => !Object.hasOwn(copy, key)) || !ids.test(copy.projectId!)
    || !ids.test(copy.actorUserId!) || !ids.test(copy.organizationId!)
    || copy.contentId !== undefined && !ids.test(copy.contentId)
    || normalizeInstanceOrigin(copy.origin!).origin !== copy.origin) throw failure();
  return { origin: copy.origin!, projectId: copy.projectId!, actorUserId: copy.actorUserId!, organizationId: copy.organizationId!,
    ...(copy.contentId !== undefined ? {contentId:copy.contentId} : {}) };
}

/** Read-only intent discovery; neither pixels nor media/attachment authority are acquired. */
export async function readStepScreenshotCapturePage(scope: StepScreenshotCaptureScope,
  ports: StepScreenshotCapturePagePorts = { currentTab, executeScript: request => chrome.scripting.executeScript(request) }
): Promise<StepScreenshotCaptureHint | null> {
  try {
    const expected = ownScope(scope);
    const original = await ports.currentTab();
    const { contentId, stepId } = editorContent(original.url, expected);
    if (expected.contentId !== undefined && expected.contentId !== contentId) throw failure();
    const unchanged = async () => {
      // Keep currentTab's native popup-startup allowance: the original last-
      // focused window and its sole active tab must still have this exact URL.
      const current = await ports.currentTab();
      if (current.id !== original.id || current.windowId !== original.windowId || current.url !== original.url) throw failure();
    };
    const first = mainResult(await ports.executeScript({ target: { tabId: original.id, frameIds: [0] }, world: 'ISOLATED', func: readInertHint }));
    await unchanged();
    const initial = payload(first.result, original.url);
    const checked = initial.text === null ? null : parseStepScreenshotCaptureHint(initial.text, { ...expected, contentId });
    if (initial.text !== null && (!checked || stepId !== undefined && checked.target.stepId !== stepId)) throw failure();
    // Bind the second read to the original document, rather than another main
    // frame that happens to reuse the same URL after navigation or reload.
    const second = mainResult(await ports.executeScript({
      target: { tabId: original.id, documentIds: [first.documentId!] }, world: 'ISOLATED', func: readInertHint
    }), first.documentId);
    await unchanged();
    const confirmed = payload(second.result, original.url);
    if (confirmed.text !== initial.text) throw failure();
    return checked;
  } catch { throw failure(); }
}
