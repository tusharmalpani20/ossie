import { parseCaptureEditorHint, parseDemoCaptureEditorHint, type AnyCaptureEditorHint } from '@ossie/shared';
import { currentTab } from './capture-page';
import { normalizeInstanceOrigin } from './instance-origin';

type EditorPageRead = {
  target: { tabId: number; frameIds: number[]; documentIds?: never }
    | { tabId: number; documentIds: string[]; frameIds?: never };
  world: 'ISOLATED';
  func: () => { href: string; text: string | null };
};
export type CaptureEditorPagePorts = {
  currentTab: typeof currentTab;
  executeScript: (request: EditorPageRead) => Promise<readonly {
    frameId: number; documentId?: string; result?: unknown;
  }[]>;
};
const ids = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const failure = () => Error('The current editor could not be checked.');

// Chrome serializes this function into the isolated main frame. It must remain
// self-contained and read-only: no application globals, collectors or page writes.
function readInertHint() {
  const nodes = document.querySelectorAll('script[type="application/json"][data-ossie-capture-editor-hint]');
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
    || page.searchParams.getAll('view').length !== 1 || !['documents', 'demos'].includes(view ?? '')
    || page.searchParams.getAll('contentId').length !== 1 || !contentId || !ids.test(contentId)) throw failure();
  return { contentId, kind: view === 'documents' ? 'document' as const : 'demo' as const };
}
function payload(value: unknown, url: string): { href: string; text: string | null } {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw failure();
  const keys = Reflect.ownKeys(value);
  if (keys.length !== 2 || !keys.every(key => key === 'href' || key === 'text')
    || !['href', 'text'].every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'))) throw failure();
  const read = value as { href: unknown; text: unknown };
  if (read.href !== url || !(read.text === null || typeof read.text === 'string' && read.text.length <= 4096)) throw failure();
  return { href: url, text: read.text };
}
function mainResult(results: Awaited<ReturnType<CaptureEditorPagePorts['executeScript']>>, documentId?: string) {
  const result = results[0];
  if (results.length !== 1 || result?.frameId !== 0 || typeof result.documentId !== 'string'
    || !result.documentId || result.documentId.length > 128
    || documentId !== undefined && result.documentId !== documentId) throw failure();
  return result;
}

/** An explicit hint read prepares no capture, binding, permission or mutation. */
export async function readCaptureEditorPage(scope: { origin: string; projectId: string },
  ports: CaptureEditorPagePorts = { currentTab, executeScript: request => chrome.scripting.executeScript(request) }
): Promise<AnyCaptureEditorHint | null> {
  try {
    const expected = { origin: scope.origin, projectId: scope.projectId };
    if (!ids.test(expected.projectId) || normalizeInstanceOrigin(expected.origin).origin !== expected.origin) throw failure();
    const original = await ports.currentTab();
    const { contentId, kind } = editorContent(original.url, expected);
    const unchanged = async () => {
      // Keep currentTab's native popup-startup allowance: the original last-
      // focused window and its sole active tab must still have this exact URL.
      const current = await ports.currentTab();
      if (current.id !== original.id || current.windowId !== original.windowId || current.url !== original.url) throw failure();
    };
    const first = mainResult(await ports.executeScript({ target: { tabId: original.id, frameIds: [0] }, world: 'ISOLATED', func: readInertHint }));
    await unchanged();
    const initial = payload(first.result, original.url);
    const parser = kind === 'document' ? parseCaptureEditorHint : parseDemoCaptureEditorHint;
    const checked = initial.text === null ? null : parser(initial.text, { ...expected, contentId });
    if (initial.text !== null && !checked) throw failure();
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
