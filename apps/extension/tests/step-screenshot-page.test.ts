import { expect, test } from 'bun:test';
import { CAPTURE_MAX_PNG_BYTES } from '../src/capture-storage';
import { takeStepScreenshot, type StepScreenshotPagePorts } from '../src/step-screenshot-page';

// Controlled native ports prove adapter sequencing, not installed Chrome grants.
const snapshot = () => ({ href: 'https://example.test/page?chosen=1#part', viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 20 } });
function fixture() {
  let current = true, focused = true, documentId = 'document-A';
  let tab = { id: 7, windowId: 3, url: snapshot().href, title: 'Chosen page' };
  let value = snapshot();
  const requests: Array<Parameters<StepScreenshotPagePorts['executeScript']>[0]> = [];
  const pixels: Array<Parameters<StepScreenshotPagePorts['captureVisibleTab']>> = [];
  let afterRead: (() => void) | undefined, afterPixels: (() => void) | undefined;
  const ports: StepScreenshotPagePorts = {
    currentTab: async () => ({ ...tab }),
    focusedTarget: async () => {
      if (!focused) throw Error('Native window unfocused');
      return { ...tab };
    },
    executeScript: async request => {
      requests.push(request);
      const result = { frameId: 0, documentId, result: structuredClone(value) };
      afterRead?.(); afterRead = undefined;
      return [result];
    },
    captureVisibleTab: async (...args) => {
      pixels.push(args); afterPixels?.(); return 'data:image/png;base64,iVBORw0KGgo=';
    }
  };
  return { ports, requests, pixels, current: () => current,
    retire: () => { current = false; }, unfocus: () => { focused = false; },
    changeTab: () => { tab = { ...tab, id: 8 }; }, navigate: () => { tab = { ...tab, url: 'https://example.test/other' }; },
    reload: () => { documentId = 'document-B'; }, scroll: () => { value = { ...value, scroll: { x: 0, y: 21 } }; },
    resize: () => { value = { ...value, viewport: { width: 801, height: 600 } }; },
    readHook: (hook: () => void) => { afterRead = hook; }, pixelHook: (hook: () => void) => { afterPixels = hook; }
  };
}

test('one explicit screenshot uses the original document and returns no recording authority', async () => {
  const f = fixture();
  expect(await takeStepScreenshot(f.current, f.ports)).toEqual({ pngDataUrl: 'data:image/png;base64,iVBORw0KGgo=', viewport: { width: 800, height: 600 } });
  expect(f.pixels).toEqual([[3, { format: 'png' }]]);
  expect(f.requests.map(request => ({ target: request.target, world: request.world }))).toEqual([
    { target: { tabId: 7, frameIds: [0] }, world: 'ISOLATED' },
    { target: { tabId: 7, documentIds: ['document-A'] }, world: 'ISOLATED' },
    { target: { tabId: 7, documentIds: ['document-A'] }, world: 'ISOLATED' }
  ]);
});

test('retired acquisition does not read a page or acquire pixels', async () => {
  const f = fixture(); f.retire();
  await expect(takeStepScreenshot(f.current, f.ports)).rejects.toThrow('The chosen page could not be captured.');
  expect(f.requests).toHaveLength(0); expect(f.pixels).toHaveLength(0);
});

test('original-tab, document, URL, focus and epoch changes before pixels refuse acquisition', async () => {
  for (const change of ['changeTab', 'navigate', 'reload', 'scroll', 'resize', 'unfocus', 'retire'] as const) {
    const f = fixture(); f.readHook(f[change]);
    await expect(takeStepScreenshot(f.current, f.ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(f.pixels).toHaveLength(0);
  }
});

test('changes during the single native pixel call discard its result without retry', async () => {
  for (const change of ['changeTab', 'navigate', 'reload', 'scroll', 'resize', 'unfocus', 'retire'] as const) {
    const f = fixture(); f.pixelHook(f[change]);
    await expect(takeStepScreenshot(f.current, f.ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(f.pixels).toHaveLength(1);
  }
});

test('malformed or non-main-frame native snapshots fail before any pixel call', async () => {
  for (const nativeResult of [[], [{ frameId: 1, documentId: 'document-A', result: snapshot() }],
    [{ frameId: 0, result: snapshot() }], [{ frameId: 0, documentId: 'x'.repeat(129), result: snapshot() }],
    [{ frameId: 0, documentId: 'document-A', result: { ...snapshot(), input: 'private' } }],
    [{ frameId: 0, documentId: 'document-A', result: { ...snapshot(), viewport: { width: 0, height: 600 } } }],
    [{ frameId: 0, documentId: 'document-A', result: { ...snapshot(), scroll: { x: 0, y: NaN } } }]]) {
    const f = fixture(); const ports = { ...f.ports, executeScript: async () => nativeResult };
    await expect(takeStepScreenshot(f.current, ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(f.pixels).toHaveLength(0);
  }
});

test('denied native read or pixel API never requests permission or retries', async () => {
  for (const operation of ['executeScript', 'captureVisibleTab'] as const) {
    const f = fixture(); let calls = 0;
    const ports = { ...f.ports, [operation]: async () => { calls++; throw Error('Detailed native denial'); } };
    await expect(takeStepScreenshot(f.current, ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(calls).toBe(1);
  }
});


test('malformed and over-limit native PNG data is discarded after one call', async () => {
  for (const data of ['data:image/jpeg;base64,iVBORw0KGgo=', 'data:image/png;base64,cG5n',
    'data:image/png;base64,iVBORw0KGgo=garbage', 'data:image/png;base64,' + 'A'.repeat(Math.ceil(CAPTURE_MAX_PNG_BYTES / 3) * 4 + 4)]) {
    const f = fixture(); let calls = 0;
    const ports = { ...f.ports, captureVisibleTab: async () => { calls++; return data; } };
    await expect(takeStepScreenshot(f.current, ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(calls).toBe(1);
  }
});

test('unsupported selected pages are refused before isolated script reads', async () => {
  for (const url of ['chrome://settings', 'file:///private/file', 'https://user:secret@example.test/',
    'https://chromewebstore.google.com/detail/id', 'https://chrome.google.com/webstore/detail/id']) {
    const f = fixture();
    const ports = { ...f.ports, currentTab: async () => ({ id: 7, windowId: 3, url, title: '' }) };
    await expect(takeStepScreenshot(f.current, ports)).rejects.toThrow('The chosen page could not be captured.');
    expect(f.requests).toHaveLength(0); expect(f.pixels).toHaveLength(0);
  }
});

test('the actual isolated reader only reads URL, viewport and scroll', async () => {
  const f = fixture(); await takeStepScreenshot(f.current, f.ports);
  const names = ['location', 'innerWidth', 'innerHeight', 'scrollX', 'scrollY', 'document', 'window'];
  const originals = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  try {
    const values = { location: { href: snapshot().href }, innerWidth: 800, innerHeight: 600, scrollX: 0, scrollY: 20 };
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { configurable: true, value });
    for (const name of ['document', 'window']) Object.defineProperty(globalThis, name, {
      configurable: true, get() { throw Error('Page DOM or application global accessed'); }
    });
    expect(f.requests[0]!.func()).toEqual(snapshot());
  } finally {
    names.forEach((name, index) => {
      if (originals[index]) Object.defineProperty(globalThis, name, originals[index]!);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});

test('default native ports preserve popup startup allowance but require focus for pixels', async () => {
  const prior = globalThis.chrome;
  let focused = false, scripts = 0, pixels = 0;
  globalThis.chrome = {
    tabs: {
      query: async () => [{ id: 7, windowId: 3, active: true, status: 'complete', url: snapshot().href }],
      get: async () => ({ id: 7, windowId: 3, active: true, status: 'complete', url: snapshot().href }),
      captureVisibleTab: async () => { pixels++; return 'data:image/png;base64,iVBORw0KGgo='; }
    },
    windows: { get: async () => ({ focused }), getLastFocused: async () => ({ id: 3 }) },
    scripting: { executeScript: async () => { scripts++; return [{ frameId: 0, documentId: 'document-A', result: snapshot() }]; } }
  } as unknown as typeof chrome;
  try {
    await expect(takeStepScreenshot(() => true)).rejects.toThrow('The chosen page could not be captured.');
    expect(scripts).toBe(1); expect(pixels).toBe(0);
    focused = true;
    expect((await takeStepScreenshot(() => true)).viewport).toEqual({ width: 800, height: 600 });
    expect(pixels).toBe(1);
  } finally { globalThis.chrome = prior; }
});
