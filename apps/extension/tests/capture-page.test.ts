import { expect, test } from "bun:test";
import { collectPage, bindCapturePage, capturePagePixels, CapturePageNavigationError, CapturePageRateLimitError, currentTab, releaseCapturePage, setCapturePageEnabled, verifyCapturePageDocument } from "../src/capture-page";
import type { PageSnapshot } from "../src/capture-types";
class ElementFake {
  isConnected = true; style = { cssText: "", visibility: "" }; textContent = ""; hidden = false; type = "";
  listeners = new Map<string, (event: unknown) => void>();
  constructor(public tagName: string) {}
  getAttribute(key: string): string | null { if (key !== "role") throw new Error("Private attribute read"); return "button"; }
  setAttribute(_key: string, _value: string) {}
  attachShadow() { return { append() {} }; }
  append(..._nodes: unknown[]) {}
  replaceChildren(..._nodes: unknown[]) {}
  remove() { this.isConnected = false; }
  addEventListener(key: string, fn: (event: unknown) => void) { this.listeners.set(key, fn); }
  removeEventListener(key: string) { this.listeners.delete(key); }
  get value() { throw new Error("Typed value read"); }
  get innerHTML() { throw new Error("DOM read"); }
  get innerText() { throw new Error("DOM read"); }
  matches(selector: string) { return selector.split(",").some(part => part.split("[", 1)[0]?.toUpperCase() === this.tagName); }
  closest(selector: string): ElementFake | null { return this.matches(selector) ? this : null; }
}
function environment(reply: (value: unknown) => Promise<unknown> = async () => ({ ok: true, data: { recording: true } })) {
  const listeners = new Map<string, (event: unknown) => void>(); const sent: unknown[] = []; const buttons: ElementFake[] = []; const nodes: ElementFake[] = []; const ticks: (() => void)[] = [];
  const windowListeners = new Map<string, (event: unknown) => void>();
  const window: Record<string, unknown> = { addEventListener: (key: string, fn: (event: unknown) => void) => windowListeners.set(key, fn), removeEventListener: (key: string) => windowListeners.delete(key) };
  const location = { href: "https://user:password@example.test/path?token=private#secret", assign(url: string) { this.href = url; } };
  const previousBadge = new ElementFake("DIV");
  const document = { title: "Synthetic page", baseURI: location.href, querySelector: () => null, querySelectorAll: (selector: string) => selector === "[data-ossie-capture-badge]" ? [previousBadge] : [],
    createElementNS: (_ns: string, tag: string) => new ElementFake(tag),
    documentElement: new ElementFake("HTML"), createElement: (tag: string) => { const item = new ElementFake(tag.toUpperCase()); nodes.push(item); if (tag === "button") buttons.push(item); return item; }, addEventListener: (key: string, fn: (event: unknown) => void) => listeners.set(key, fn), removeEventListener: (key: string) => listeners.delete(key) };
  const chrome = { runtime: { id: "ossie-test", sendMessage: async (message: unknown) => { sent.push(message); return reply(message); } } };
  const run = new Function("window", "document", "location", "innerWidth", "innerHeight", "scrollX", "scrollY", "chrome", "Element", "setInterval", "clearInterval", `return (${collectPage.toString()})("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", true)`);
  run(window, document, location, 800, 600, 0, 0, chrome, ElementFake, (tick: () => void) => { ticks.push(tick); return 1; }, () => {});
  const click = (isTrusted = true, target = new ElementFake("INPUT"), overrides = {}, pageHandler?: (event: { defaultPrevented: boolean }) => void) => {
    const event = { isTrusted, button: 0, clientX: 400, clientY: 150, target, defaultPrevented: false, composedPath: () => [target], preventDefault: () => { throw new Error("Click prevented"); }, stopPropagation: () => { throw new Error("Click changed"); }, ...overrides };
    listeners.get("click")!(event); pageHandler?.(event); windowListeners.get("click")?.(event);
  };
  return { sent, click, window, buttons, ticks, nodes, location, previousBadge, invalidateRuntime: () => { chrome.runtime.id = ""; } };
}
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
test("injected collector is self-contained and only sends trusted generic metadata without DOM/input secrets", async () => {
  const page = environment();
  expect(page.previousBadge.isConnected).toBe(false);
  page.click(false); expect(page.sent).toHaveLength(0);
  page.click(true); await flush();
  expect(page.sent).toHaveLength(1);
  expect(page.sent[0]).toMatchObject({ action: "captureEvent", nonce: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", event: "click", metadata: { instruction: "Focus the field", sourceUrl: "https://example.test/path", click: { x: .5, y: .25 }, target: { tag: "input", role: "button" } } });
  expect(JSON.stringify(page.sent)).not.toContain("private"); expect(JSON.stringify(page.sent)).not.toContain("password");
});
test("a static heading suggests reading its section", async () => {
  const page = environment();
  const heading = new class extends ElementFake {
    constructor() { super("H2"); }
    override getAttribute(key: string) { return key === "role" ? null : super.getAttribute(key); }
    getClientRects() { return [{}]; }
    override get innerText() { return "  Photo tour\n "; }
  }();
  page.click(true, heading);
  await flush();
  expect(page.sent[0]).toMatchObject({ metadata: { instruction: "Read Photo tour" } });
});
test("a section link preserves the pre-jump click, names the rendered control, and then follows the fragment", async () => {
  let finish!: (result: unknown) => void;
  const page = environment(() => new Promise(resolve => { finish = resolve; }));
  const anchor = new class extends ElementFake {
    constructor() { super("A"); }
    override getAttribute(key: string) {
      if (key === "href") return "#Cities";
      if (key === "role") return "link";
      if (key === "target") return null;
      return super.getAttribute(key);
    }
    hasAttribute() { return false; }
    getClientRects() { return [{}]; }
    override get innerText() { return "  Cities\n "; }
  }();
  const linkedHeading = new class extends ElementFake {
    constructor() { super("H2"); }
    override closest(selector: string) { return anchor.closest(selector) ?? super.closest(selector); }
    getClientRects() { return [{}]; }
    override get innerText() { return "Cities"; }
  }();
  let deferred = false;
  page.click(true, linkedHeading, { cancelable: true, preventDefault: () => { deferred = true; } });
  expect(deferred).toBe(true);
  expect(page.location.href.endsWith("#secret")).toBe(true);
  expect(page.sent[0]).toMatchObject({ beforeNavigation: true, metadata: { instruction: "Jump to Cities", sourceUrl: "https://example.test/path", click: { x: .5, y: .25 } } });
  finish({ ok: true }); await flush();
  expect(page.location.href.endsWith("#Cities")).toBe(true);
  const canceled = environment();
  canceled.click(true, anchor, { cancelable: true }, event => { event.defaultPrevented = true; });
  await flush();
  expect(canceled.location.href.endsWith("#secret")).toBe(true);
});
test("indicator Pause stops collection synchronously and heartbeat broker loss stops a restarted binding", async () => {
  const page = environment();
  page.buttons[0].listeners.get("click")!({ isTrusted: false }); page.click(); expect(page.sent).toHaveLength(1);
  page.buttons[0].listeners.get("click")!({ isTrusted: true }); page.click(); expect(page.sent).toHaveLength(2);
  expect(page.sent[1]).toMatchObject({ event: "pause" });
  const lost = environment(async () => ({ ok: true, data: { recording: false } }));
  lost.ticks[0](); await flush(); lost.click();
  expect(lost.sent).toHaveLength(1); expect(lost.sent[0]).toMatchObject({ action: "captureHeartbeat" });
  const removed = environment(); removed.nodes[0].remove(); removed.click();
  expect(removed.sent).toHaveLength(1); expect(removed.sent[0]).toMatchObject({ event: "pause" });
  removed.click(); expect(removed.sent).toHaveLength(1);
  const rejected = environment(async () => ({ ok: false })); rejected.click(); await flush(); rejected.click(); expect(rejected.sent).toHaveLength(1);
});
test("the recording badge moves by keyboard and only trusted Finish can request review", async () => {
  const page = environment();
  const [, finish, grip] = page.buttons;
  const host = page.nodes[0];
  Object.assign(host, {offsetLeft: 20, offsetTop: 40, offsetWidth: 200, offsetHeight: 48});
  grip.listeners.get("keydown")!({ isTrusted: true, key: "ArrowDown", preventDefault() {} });
  expect(host.style).toMatchObject({top: "56px", left: "20px"});
  await finish.listeners.get("click")!({isTrusted: false});
  expect(page.sent).toEqual([]);
  await finish.listeners.get("click")!({isTrusted: true});
  page.click();
  expect(page.sent).toHaveLength(1);
  expect(page.sent[0]).toMatchObject({action: "captureEvent", event: "review"});
  await finish.listeners.get("click")!({isTrusted: true});
  expect(page.sent[1]).toMatchObject({action: "captureEvent", event: "controls"});
});
test("an invalidated extension removes its paused badge without waking its worker", () => {
  const page = environment();
  page.buttons[0].listeners.get("click")!({ isTrusted: true });
  page.ticks[0]();
  expect(page.nodes[0].isConnected).toBe(true);
  page.invalidateRuntime();
  page.ticks[0]();
  expect(page.nodes[0].isConnected).toBe(false);
  expect(page.window.__ossieCapture).toBeUndefined();
  expect(page.sent).toHaveLength(1);
});
test("release removes only the bound document's collector and its badge", async () => {
  const previous = globalThis.chrome;
  const page = environment();
  const binding = { tabId: 1, windowId: 3, documentId: "document-A", nonce: "A".repeat(43), documentUrl: "https://example.test/" };
  const executeScript = async (request: { target: unknown; world: string; args: [string]; func: (nonce: string) => void }) => {
    expect(request.target).toEqual({ tabId: 1, documentIds: ["document-A"] });
    expect(request.world).toBe("ISOLATED");
    new Function("window", "nonce", `return (${request.func.toString()})(nonce)`)(page.window, request.args[0]);
    return [];
  };
  try {
    globalThis.chrome = { scripting: { executeScript } } as unknown as typeof chrome;
    await releaseCapturePage({ ...binding, nonce: "B".repeat(43) });
    expect(page.nodes[0].isConnected).toBe(true);
    await releaseCapturePage(binding);
    expect(page.nodes[0].isConnected).toBe(false);
    expect(page.window.__ossieCapture).toBeUndefined();
    expect(page.buttons[0].listeners.has("click")).toBe(false);
  } finally { globalThis.chrome = previous; }
});
function driverEnvironment(after: Partial<PageSnapshot> = {}, screenshotError?: string) {
  const snapshot: PageSnapshot = { href: "https://example.test/", title: "Synthetic", viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 0 } };
  let captured = false; let active = true; let documentId = "document-A"; let focused = true; let lastFocusedId = 3;
  let hidden = false;
  let navigateOnHide: string | undefined;
  const navigation: Pick<chrome.tabs.Tab, "status" | "url" | "pendingUrl"> = { status: "complete", url: snapshot.href };
  const chrome = { windows: { get: async () => ({ focused }), getLastFocused: async () => ({ id: lastFocusedId }) }, tabs: { get: async () => ({ id: 1, windowId: 3, active, ...navigation }), query: async () => [{ id: active ? 1 : 2, windowId: 3, url: snapshot.href, title: "Synthetic" }], captureVisibleTab: async () => {
    expect(hidden).toBe(true);
    captured = true;
    if (screenshotError) throw new Error(screenshotError);
    return "data:image/png;base64,fixture";
  } }, scripting: { executeScript: async (args: { target: { documentIds?: string[] }; args?: unknown[]; func: Function }) => {
    if (args.func.toString().includes("state.hideBadge")) {
      hidden = args.args?.[1] === true;
      if (hidden && navigateOnHide) {
        navigation.url = navigateOnHide;
        throw new Error("Synthetic old document disappeared.");
      }
    }
    return [{ frameId: 0, documentId, result: typeof args.args?.[1] === "boolean" && args.target.documentIds ? true : captured ? { ...snapshot, ...after } : snapshot }];
  } } };
  return { chrome, snapshot, navigation, changeTab: () => { active = false; }, changeDocument: () => { documentId = "document-B"; }, focus: (value: boolean, lastId = 3) => { focused = value; lastFocusedId = lastId; }, didCapture: () => captured, badgeHidden: () => hidden, navigateOnHide: (url: string) => { navigateOnHide = url; } };
}
test("a navigation between initial proof and badge hiding skips pixels before the tab event", async () => {
  const previous = globalThis.chrome;
  try {
    const page = driverEnvironment();
    globalThis.chrome = page.chrome as unknown as typeof chrome;
    const nonce = "A".repeat(43);
    const { binding } = await bindCapturePage(1, 3, nonce);
    page.navigateOnHide("https://example.test/next");
    await expect(capturePagePixels(binding, page.snapshot, () => true)).rejects.toBeInstanceOf(CapturePageNavigationError);
    expect(page.didCapture()).toBe(false);
    page.navigation.url = "https://other.test/";
    await expect(bindCapturePage(1, 3, nonce, "https://example.test")).rejects.toThrow("original active page changed");
  } finally { globalThis.chrome = previous; }
});
test("badge cleanup survives a worker restart using only its document locator", async () => {
  const previous = globalThis.chrome;
  const page = driverEnvironment();
  const storage = new Map<string, unknown>();
  const session = {
    set: async (entries: Record<string, unknown>) => { for (const [key, value] of Object.entries(entries)) storage.set(key, value); },
    get: async (key: string) => ({ [key]: storage.get(key) }),
    remove: async (key: string) => { storage.delete(key); },
  };
  try {
    globalThis.chrome = { ...page.chrome, storage: { session } } as unknown as typeof chrome;
    const nonce = "A".repeat(43);
    await bindCapturePage(1, 3, nonce);
    expect([...storage.values()]).toEqual([{ tabId: 1, documentId: "document-A", nonce }]);
    const released: unknown[] = [];
    globalThis.chrome = { storage: { session }, scripting: { executeScript: async (request: unknown) => { released.push(request); return []; } } } as unknown as typeof chrome;
    await releaseCapturePage(null);
    expect(released).toEqual([expect.objectContaining({ target: { tabId: 1, documentIds: ["document-A"] }, args: [nonce] })]);
    expect(storage.size).toBe(0);
    await releaseCapturePage(null);
    expect(released).toHaveLength(1);
  } finally { globalThis.chrome = previous; }
});
test("fragment loading permits pixels only from the bound document", async () => {
  const previous = globalThis.chrome;
  try {
    const page = driverEnvironment(); globalThis.chrome = page.chrome as unknown as typeof chrome;
    page.navigation.url = "https://example.test/?view=map#Cities";
    const { binding } = await bindCapturePage(1, 3, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    page.navigation.status = "loading";
    expect(await capturePagePixels(binding, page.snapshot, () => true)).toContain("data:image/png");
    page.navigation.pendingUrl = "https://example.test/?view=other#Cities";
    await expect(capturePagePixels(binding, page.snapshot, () => true)).rejects.toThrow();
    page.navigation.pendingUrl = "https://example.test/?view=map#Understand";
    page.changeDocument();
    await expect(capturePagePixels(binding, page.snapshot, () => true)).rejects.toThrow("The captured document changed");
  } finally { globalThis.chrome = previous; }
});
test("passive document verification proves the original collector without checking window focus or taking pixels", async () => {
  const previous = globalThis.chrome;
  const page = environment();
  const binding = { tabId: 1, windowId: 3, documentId: "document-A", nonce: "A".repeat(43), documentUrl: "https://example.test/" };
  let documentId = binding.documentId, frameId = 0;
  const executeScript = async (request: { target: unknown; world: string; args: [string]; func: (nonce: string) => boolean }) => {
    expect(request.target).toEqual({ tabId: binding.tabId, documentIds: [binding.documentId] });
    expect(request.world).toBe("ISOLATED");
    const result = new Function("window", "nonce", `return (${request.func.toString()})(nonce)`)(page.window, request.args[0]);
    return [{ documentId, frameId, result }];
  };
  try {
    globalThis.chrome = { scripting: { executeScript } } as unknown as typeof chrome;
    await verifyCapturePageDocument(binding);
    await expect(verifyCapturePageDocument({ ...binding, nonce: "B".repeat(43) })).rejects.toThrow("The captured document changed");
    documentId = "document-B";
    await expect(verifyCapturePageDocument(binding)).rejects.toThrow("The captured document changed");
    documentId = binding.documentId; frameId = 1;
    await expect(verifyCapturePageDocument(binding)).rejects.toThrow("The captured document changed");
  } finally { globalThis.chrome = previous; }
});
test("native popup startup permits only the last focused window while pixel capture requires actual focus", async () => {
  const previous = globalThis.chrome;
  try {
    const popup = driverEnvironment(); popup.focus(false); globalThis.chrome = popup.chrome as unknown as typeof chrome;
    expect((await currentTab()).windowId).toBe(3);
    const { binding } = await bindCapturePage(1, 3, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    await setCapturePageEnabled(binding, true);
    await expect(capturePagePixels(binding, popup.snapshot, () => true)).rejects.toThrow();
    expect(popup.didCapture()).toBe(false);
    popup.focus(true); expect(await capturePagePixels(binding, popup.snapshot, () => true)).toContain("data:image/png");
    popup.focus(false, 4);
    await expect(currentTab()).rejects.toThrow();
    await expect(bindCapturePage(1, 3, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).rejects.toThrow();
    await expect(setCapturePageEnabled(binding, true)).rejects.toThrow();
  } finally { globalThis.chrome = previous; }
});
test("browser driver binds actual main document and discards pixels after viewport/scroll/tab/document/epoch changes", async () => {
  const previous = globalThis.chrome;
  try {
    const stable = driverEnvironment(); globalThis.chrome = stable.chrome as unknown as typeof chrome;
    expect((await currentTab()).id).toBe(1);
    const { binding } = await bindCapturePage(1, 3, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"); expect(binding.documentId).toBe("document-A");
    expect(await capturePagePixels(binding, stable.snapshot, () => true)).toContain("data:image/png");
    expect(stable.badgeHidden()).toBe(false);
    const failed = driverEnvironment({}, "Screenshot failed"); globalThis.chrome = failed.chrome as unknown as typeof chrome;
    await expect(capturePagePixels(binding, failed.snapshot, () => true)).rejects.toThrow("Screenshot failed");
    expect(failed.badgeHidden()).toBe(false);
    for (const difference of [{ scroll: { x: 0, y: 15 } }, { viewport: { width: 799, height: 600 } }, { href: "https://example.test/next" }, { title: "Another page" }]) {
      const changed = driverEnvironment(difference); globalThis.chrome = changed.chrome as unknown as typeof chrome;
      await expect(capturePagePixels(binding, changed.snapshot, () => true)).rejects.toThrow();
    }
    const switched = driverEnvironment(); globalThis.chrome = switched.chrome as unknown as typeof chrome; switched.changeTab();
    await expect(capturePagePixels(binding, switched.snapshot, () => true)).rejects.toThrow();
    const navigated = driverEnvironment(); globalThis.chrome = navigated.chrome as unknown as typeof chrome; navigated.changeDocument();
    await expect(capturePagePixels(binding, navigated.snapshot, () => true)).rejects.toThrow();
    const epoch = driverEnvironment(); globalThis.chrome = epoch.chrome as unknown as typeof chrome;
    await expect(capturePagePixels(binding, epoch.snapshot, () => false)).rejects.toThrow();
  } finally { globalThis.chrome = previous; }
});

test("workflow captures a menu after its scroll settles while exact screenshots still reject movement", async () => {
  const previous = globalThis.chrome;
  try {
    const page = driverEnvironment();
    globalThis.chrome = page.chrome as unknown as typeof chrome;
    const { binding } = await bindCapturePage(1, 3, "A".repeat(43));
    const clicked = structuredClone(page.snapshot);
    page.snapshot.scroll.y = 120;
    await expect(capturePagePixels(binding, clicked, () => true)).rejects.toThrow("page moved");
    expect(await capturePagePixels(binding, clicked, () => true, true)).toContain("data:image/png");
    const moved = driverEnvironment({ scroll: { x: 0, y: 240 } });
    globalThis.chrome = moved.chrome as unknown as typeof chrome;
    await expect(capturePagePixels(binding, clicked, () => true, true)).rejects.toThrow("active page moved");
  } finally { globalThis.chrome = previous; }
});

test("Chrome's screenshot quota is distinguished from access or screenshot failure", async () => {
  const previous = globalThis.chrome;
  try {
    const page = driverEnvironment({}, "This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.");
    globalThis.chrome = page.chrome as unknown as typeof chrome;
    const { binding } = await bindCapturePage(1, 3, "A".repeat(43));
    await expect(capturePagePixels(binding, page.snapshot, () => true)).rejects.toBeInstanceOf(CapturePageRateLimitError);
    expect(page.badgeHidden()).toBe(false);
  } finally { globalThis.chrome = previous; }
});
