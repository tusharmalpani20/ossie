import type { CaptureMetadata, PageBinding, PageSnapshot } from "./capture-types";

type CapturePageState = {
  nonce: string;
  enabled: boolean;
  snapshot: () => PageSnapshot;
  enable: (value: boolean) => void;
  hideBadge: (hidden: boolean) => Promise<void>;
  cleanup: () => void;
};
type BadgeTarget = Pick<PageBinding, "tabId" | "documentId" | "nonce">;
const badgeTargetKey = "captureBadgeTarget";

// Chrome serializes this function into an isolated MAIN-FRAME world. Keep it
// self-contained: imported helpers are unavailable inside the injected function.
export function collectPage(nonce: string, enabled = false, expectedOrigin?: string) {
  if (expectedOrigin && location.origin !== expectedOrigin) throw new Error("The site changed before capture could continue.");
  const isolated = window as unknown as {
    __ossieCapture?: CapturePageState;
  };
  isolated.__ossieCapture?.cleanup();
  const badgeAttribute = "data-ossie-capture-badge";
  // Reloading the unpacked extension can leave the previous isolated world's
  // indicator in the document. Retire it before starting a new binding.
  document.querySelectorAll(`[${badgeAttribute}]`).forEach(badge => badge.remove());
  let recording = enabled;
  const host = document.createElement("div");
  host.setAttribute(badgeAttribute, "");
  const shadow = host.attachShadow({ mode: "closed" });
  const status = document.createElement("span");
  const pause = document.createElement("button");
  const finish = document.createElement("button");
  const grip = document.createElement("button");
  // Fixed view boxes keep controls centered regardless of the page's fonts.
  const icons = {
    pause: "M8 5v14M16 5v14",
    finish: "M4 12l5 5L20 6",
    open: "M5 19L19 5M6 5h13v13",
    grip: "M8 4h0M16 4h0M8 12h0M16 12h0M8 20h0M16 20h0",
  };
  const button = (element: HTMLButtonElement, label: string, icon: keyof typeof icons) => {
    element.type = "button";
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", icons[icon]);
    svg.append(path);
    element.replaceChildren(svg);
    element.title = label;
    element.setAttribute("aria-label", label);
  };
  button(pause, "Pause Ossie capture", "pause");
  button(finish, "Finish and review in Ossie", "finish");
  button(grip, "Move capture controls with arrow keys or drag", "grip");
  grip.className = "grip";
  host.style.cssText = "position:fixed;right:12px;top:12px;z-index:2147483647;";
  const style = document.createElement("style");
  style.textContent = `
    :host{font:600 13px/1.3 system-ui;color:#fff}
    div{display:flex;gap:4px;align-items:center;background:#27165d;border:2px solid #fff;
      border-radius:14px;padding:4px;box-shadow:0 2px 9px #17112240;user-select:none}
    span{display:flex;align-items:center;gap:6px;margin-inline-end:8px;white-space:nowrap}
    span:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#ffc857}
    span.live:before{background:#ff7790}
    button:not([hidden]){display:grid;place-items:center}
    svg{width:18px;height:18px;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;fill:none;pointer-events:none}
    .grip svg{stroke-width:4}
    button{padding:0;background:#fff;color:#27165d;border:0;border-radius:8px;width:34px;height:34px;cursor:pointer}
    button:hover{background:#e8e1ff}
    button:focus-visible{outline:3px solid #ffc857;outline-offset:1px}
    .grip{touch-action:none;background:transparent;color:#fff;cursor:grab;width:26px}
    .grip:hover{background:#ffffff20}
    .grip:active{cursor:grabbing}
  `;
  const bar = document.createElement("div");
  bar.append(grip, status, pause, finish);
  shadow.append(style, bar);
  document.documentElement.append(host);
  const move = (left: number, top: number) => {
    host.style.right = "auto";
    host.style.left = Math.max(0, Math.min(left, innerWidth - host.offsetWidth)) + "px";
    host.style.top = Math.max(0, Math.min(top, innerHeight - host.offsetHeight)) + "px";
  };
  const clamp = () => move(host.offsetLeft, host.offsetTop);
  window.addEventListener("resize", clamp);
  let offsetX = 0, offsetY = 0;
  grip.addEventListener("pointerdown", event => {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
    offsetX = event.clientX - host.offsetLeft;
    offsetY = event.clientY - host.offsetTop;
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener("pointermove", event => {
    if (event.isTrusted && event.isPrimary && grip.hasPointerCapture(event.pointerId))
      move(event.clientX - offsetX, event.clientY - offsetY);
  });
  grip.addEventListener("keydown", event => {
    if (!event.isTrusted || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const delta = event.shiftKey ? 64 : 16;
    move(host.offsetLeft + (event.key === "ArrowLeft" ? -delta : event.key === "ArrowRight" ? delta : 0),
      host.offsetTop + (event.key === "ArrowUp" ? -delta : event.key === "ArrowDown" ? delta : 0));
  });
  const snapshot = (): PageSnapshot => {
    if (!host.isConnected) throw new Error("The recording indicator is unavailable.");
    const url = new URL(location.href);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsupported capture page.");
    url.username = ""; url.password = ""; url.search = ""; url.hash = "";
    return { href: url.href, title: document.title.replace(/\0/g, "").slice(0, 255), viewport: { width: innerWidth, height: innerHeight }, scroll: { x: scrollX, y: scrollY } };
  };
  const enable = (value: boolean) => {
    value = value && host.isConnected;
    recording = value;
    if (isolated.__ossieCapture?.nonce === nonce) isolated.__ossieCapture.enabled = value;
    status.textContent = value ? "Ossie recording" : "Ossie paused";
    status.className = value ? "live" : "";
    pause.hidden = !value;
    if (value) button(finish, "Finish and review in Ossie", "finish");
    else button(finish, "Open Ossie capture controls", "open");
    if (host.style.left) clamp();
  };
  const send = (message: Record<string, unknown>, heartbeat = false) => {
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Capture broker unavailable.")), heartbeat ? 2000 : 40000); });
    return Promise.race([chrome.runtime.sendMessage(message), timeout]).then(reply => {
      if (!reply?.ok || heartbeat && reply.data?.recording !== true) enable(false);
    }).catch(() => enable(false)).finally(() => clearTimeout(timer));
  };
  const hideBadge = async (hidden: boolean) => {
    bar.style.visibility = hidden ? "hidden" : "";
    // Give Chromium a paint before captureVisibleTab reads the composited frame.
    if (hidden) await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error("The recording badge did not repaint.")), 1000);
      requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(deadline); resolve(); }));
    });
  };
  const pauseClick = (event: MouseEvent) => {
    if (!event.isTrusted || !recording) return;
    enable(false); // Do not wait for a queued upload or broker response.
    send({ action: "captureEvent", nonce, event: "pause" });
  };
  pause.addEventListener("click", pauseClick);
  const finishClick = async (event: MouseEvent) => {
    if (!event.isTrusted || finish.disabled || !host.isConnected) return;
    const action = recording ? "review" : "controls";
    // Resume and all draft mutations remain in the trusted extension UI.
    if (recording) enable(false);
    finish.disabled = true;
    try {
      const reply = await chrome.runtime.sendMessage({ action: "captureEvent", nonce, event: action });
      if (!reply?.ok || reply.data?.openManually) status.textContent = "Open Ossie in toolbar";
    } catch {
      status.textContent = "Open Ossie in toolbar";
    } finally {
      finish.disabled = false;
      if (host.style.left) clamp();
    }
  };
  finish.addEventListener("click", finishClick);
  const click = (event: MouseEvent, afterHandlers = false) => {
    if (!recording) return;
    if (!host.isConnected) { enable(false); send({ action: "captureEvent", nonce, event: "pause" }); return; }
    if (!event.isTrusted || event.button !== 0 || event.composedPath().includes(host)) return;
    const target = event.target instanceof Element ? event.target : null;
    const action = target?.closest("a[href],button,summary");
    const control = action ?? target?.closest("h1,h2,h3,h4,h5,h6");
    const allowedTags = ["a", "button", "input", "select", "textarea", "label", "summary", "div", "span", "img"];
    const allowedRoles = ["button", "link", "checkbox", "radio", "menuitem", "tab", "textbox", "combobox", "option", "switch", "slider"];
    // Record only the action and bounded rendered labels of the clicked control.
    // Never read input values, accessible-name attributes or arbitrary page text.
    const tag = target?.tagName.toLowerCase() || "other";
    const role = target?.getAttribute("role") || null;
    let current: PageSnapshot;
    try { current = snapshot(); } catch { enable(false); return; }
    const { width, height } = current.viewport;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 32768 || height > 32768 || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY) || event.clientX < 0 || event.clientY < 0 || event.clientX > width || event.clientY > height) { enable(false); return; }
    const safeTag = allowedTags.includes(tag) ? tag : "other";
    const safeRole = role && allowedRoles.includes(role) ? role : null;
    const controlTag = control?.tagName.toLowerCase();
    const from = location.href;
    let section: URL | undefined;
    if (controlTag === "a" && control && event.cancelable && !event.defaultPrevented &&
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !control.hasAttribute("download")) {
      const targetWindow = control.getAttribute("target") ?? document.querySelector("base[target]")?.getAttribute("target");
      const href = control.getAttribute("href");
      if (href && (!targetWindow || targetWindow.toLowerCase() === "_self")) {
        try {
          const destination = new URL(href, document.baseURI);
          if (destination.hash && destination.href.split("#", 1)[0] === from.split("#", 1)[0]) section = destination;
        } catch { /* Leave links with invalid destinations to the browser. */ }
      }
    }
    // Let page handlers cancel their own section navigation before we defer it.
    if (!afterHandlers && section) {
      sectionClicks.add(event);
      return;
    }
    const label = control && !control.closest("[contenteditable],input,textarea,select") &&
      control.getClientRects().length && "innerText" in control && typeof control.innerText === "string"
      ? control.innerText.replace(/[\s\0]+/g, " ").trim().slice(0, 80)
      : "";
    const link = controlTag === "a" || safeRole === "link";
    const staticHeading = !!control && !action && !safeRole;
    const verb = section ? "Jump to" : link ? "Open" : staticHeading ? "Read" : "Select";
    const instruction = label ? `${verb} ${label}` :
      section ? "Jump to a section" :
      link ? "Open the link" :
      staticHeading ? "Read the section" :
      ["input", "textarea"].includes(tag) ? "Focus the field" :
      tag === "select" ? "Choose an option" :
      controlTag === "button" || safeRole === "button" ? "Press the button" : "Select a point on the page";
    const metadata: CaptureMetadata = { instruction, pageTitle: current.title, sourceUrl: current.href,
      viewport: current.viewport, click: { x: event.clientX / width, y: event.clientY / height }, target: { tag: safeTag, role: safeRole }, capturedAt: new Date().toISOString() };
    // Hold native section scrolling until the screenshot of the clicked link is safe.
    if (section) event.preventDefault();
    void send({ action: "captureEvent", nonce, event: "click", metadata, snapshot: current, ...(section ? { beforeNavigation: true } : {}) }).then(() => {
      if (section && location.href === from && host.isConnected) location.assign(section.href);
    });
  };
  const sectionClicks = new WeakSet<MouseEvent>();
  const captureClick = (event: MouseEvent) => click(event);
  const finishSectionClick = (event: MouseEvent) => { if (sectionClicks.has(event)) click(event, true); };
  document.addEventListener("click", captureClick, true);
  window.addEventListener("click", finishSectionClick);
  const watchdog = setInterval(() => {
    // An unpacked reload invalidates this isolated world even when paused.
    if (!chrome.runtime?.id) { isolated.__ossieCapture?.cleanup(); return; }
    if (!recording) return;
    if (!host.isConnected) { enable(false); send({ action: "captureEvent", nonce, event: "pause" }); return; }
    send({ action: "captureHeartbeat", nonce }, true);
  }, 2000);
  const leaving = () => {
    if (!recording) return;
    enable(false);
    void send({ action: "captureEvent", nonce, event: "navigation" });
  };
  window.addEventListener("pagehide", leaving);
  isolated.__ossieCapture = { nonce, enabled, snapshot, enable, hideBadge, cleanup: () => {
    recording = false; clearInterval(watchdog); document.removeEventListener("click", captureClick, true); window.removeEventListener("click", finishSectionClick); pause.removeEventListener("click", pauseClick);
    finish.removeEventListener("click", finishClick);
    window.removeEventListener("resize", clamp);
    window.removeEventListener("pagehide", leaving); host.remove();
    if (isolated.__ossieCapture?.nonce === nonce) delete isolated.__ossieCapture;
  } };
  enable(enabled);
  return snapshot();
}
export class CapturePageError extends Error {}
export class CapturePageMovedError extends CapturePageError {}
export class CapturePageRateLimitError extends CapturePageError {}
export class CapturePageNavigationError extends CapturePageError {
  constructor(readonly ready: boolean) { super("The recording tab navigated before its screenshot."); }
}
function supported(url: string) {
  try {
    const value = new URL(url);
    return ["http:", "https:"].includes(value.protocol) && !value.username && !value.password && value.hostname !== "chromewebstore.google.com" && !(value.hostname === "chrome.google.com" && value.pathname.startsWith("/webstore"));
  } catch { return false; }
}
async function activeTarget(tabId: number, windowId: number, allowPopupStartup = false, documentUrl?: string, expectedOrigin?: string) {
  const [tab, window, active] = await Promise.all([chrome.tabs.get(tabId), chrome.windows.get(windowId), chrome.tabs.query({ active: true, windowId })]);
  // The native action popup can transiently leave every normal Chrome window
  // unfocused. Only startup may accept its original last-focused window; pixel
  // reads continue to require actual focus before and after capture.
  const focused = window.focused || allowPopupStartup && (await chrome.windows.getLastFocused()).id === windowId;
  // Chrome can mark an active document as loading after a fragment jump. For a
  // bound read, the script below still has to prove its document ID and nonce.
  const sameDocumentUrl = documentUrl !== undefined && tab.url?.split("#", 1)[0] === documentUrl;
  const pendingSection = sameDocumentUrl && tab.pendingUrl && tab.pendingUrl !== tab.url &&
    tab.pendingUrl.includes("#") && tab.pendingUrl.split("#", 1)[0] === tab.url?.split("#", 1)[0];
  const unavailable = () => new CapturePageError("Capture paused because the original active page changed or is unavailable.");
  if (!focused || tab.id !== tabId || tab.windowId !== windowId || !tab.active || active.length !== 1 || active[0]?.id !== tabId ||
      tab.discarded || !tab.url || !supported(tab.url)) throw unavailable();
  if (expectedOrigin && new URL(tab.url).origin !== expectedOrigin) throw unavailable();
  const pending = tab.pendingUrl && !pendingSection ? tab.pendingUrl : undefined;
  if (documentUrl !== undefined && (!sameDocumentUrl || pending)) {
    const next = pending ?? tab.url;
    if (supported(next) && new URL(next).origin === new URL(documentUrl).origin && new URL(tab.url).origin === new URL(documentUrl).origin)
      throw new CapturePageNavigationError(!pending && tab.status === "complete");
    throw unavailable();
  }
  if (pending || tab.status === "loading" && !sameDocumentUrl) {
    if (expectedOrigin && (!pending || supported(pending) && new URL(pending).origin === expectedOrigin))
      throw new CapturePageNavigationError(false);
    throw unavailable();
  }
  return tab;
}
export async function currentTab(): Promise<{ id: number; windowId: number; url: string; title: string }> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (tabs.length !== 1 || typeof tab?.id !== "number" || !tab.url || !supported(tab.url)) throw new CapturePageError("Choose a supported HTTP or HTTPS page and invoke Ossie from that tab.");
  await activeTarget(tab.id, tab.windowId, true);
  return { id: tab.id, windowId: tab.windowId, url: tab.url, title: (tab.title || "").slice(0, 255) };
}
export async function bindCapturePage(tabId: number, windowId: number, nonce: string, expectedOrigin?: string): Promise<{ binding: PageBinding; snapshot: PageSnapshot }> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(nonce)) throw new CapturePageError("The capture binding could not be established.");
  const tab = await activeTarget(tabId, windowId, true, undefined, expectedOrigin);
  const results = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: "ISOLATED", func: collectPage, args: expectedOrigin ? [nonce, false, expectedOrigin] : [nonce, false] });
  const result = results[0];
  if (results.length !== 1 || result?.frameId !== 0 || !result.documentId || !result.result) throw new CapturePageError("The main page could not grant capture access. Invoke Ossie from the original tab again.");
  const binding = { tabId, windowId, documentId: result.documentId, nonce, documentUrl: tab.url!.split("#", 1)[0]! };
  const snapshot = await readCapturePage(binding, true);
  if (expectedOrigin) await activeTarget(tabId, windowId, true, binding.documentUrl);
  if (!sameSnapshot(snapshot, result.result)) throw new CapturePageError("The page changed while capture access was being established.");
  // A paused worker can go idle. Retain only enough to remove its badge, never
  // enough to restore recording authority.
  const badgeTarget: BadgeTarget = { tabId, documentId: binding.documentId, nonce };
  await chrome.storage?.session?.set({ [badgeTargetKey]: badgeTarget }).catch(() => {});
  return { binding, snapshot };
}
// The optional startup flag is only for binding from the native action popup.
// Screenshot validation calls omit it and always require actual window focus.
export async function readCapturePage(binding: PageBinding, allowPopupStartup = false): Promise<PageSnapshot> {
  await activeTarget(binding.tabId, binding.windowId, allowPopupStartup, allowPopupStartup ? undefined : binding.documentUrl);
  const results = await chrome.scripting.executeScript({ target: { tabId: binding.tabId, documentIds: [binding.documentId] }, world: "ISOLATED", func: (nonce: string) => {
    const state = (window as unknown as { __ossieCapture?: { nonce: string; snapshot: () => PageSnapshot } }).__ossieCapture;
    return state?.nonce === nonce ? state.snapshot() : null;
  }, args: [binding.nonce] }).catch(async error => {
    if (allowPopupStartup) throw error;
    // The old main document can disappear before tabs.onUpdated reaches the
    // worker. Recheck the browser-owned tab identity, never the rejected pixels.
    const tab = await activeTarget(binding.tabId, binding.windowId, false, binding.documentUrl);
    throw new CapturePageNavigationError(tab.status === "complete");
  });
  const result = results[0];
  if (results.length !== 1 || result?.documentId !== binding.documentId || result.frameId !== 0 || !result.result) throw new CapturePageError("The captured document changed. Capture is paused.");
  return result.result;
}
export async function verifyCapturePageDocument(binding: PageBinding): Promise<void> {
  // Load-complete events can arrive while the native popup owns focus. Verify
  // the original collector without reading the viewport or authorizing pixels.
  const results = await chrome.scripting.executeScript({
    target: { tabId: binding.tabId, documentIds: [binding.documentId] },
    world: "ISOLATED",
    func: (nonce: string) => (window as unknown as { __ossieCapture?: CapturePageState }).__ossieCapture?.nonce === nonce,
    args: [binding.nonce],
  });
  const result = results[0];
  if (results.length !== 1 || result?.documentId !== binding.documentId || result.frameId !== 0 || result.result !== true)
    throw new CapturePageError("The captured document changed. Capture is paused.");
}
export async function setCapturePageEnabled(binding: PageBinding, enabled: boolean): Promise<void> {
  // Disabling should still reach the original document when its tab is no longer
  // active; enabling must freshly prove original tab/window authority.
  if (enabled) await activeTarget(binding.tabId, binding.windowId, true, binding.documentUrl);
  const results = await chrome.scripting.executeScript({ target: { tabId: binding.tabId, documentIds: [binding.documentId] }, world: "ISOLATED", func: (nonce: string, value: boolean) => {
    const state = (window as unknown as { __ossieCapture?: { nonce: string; enabled: boolean; enable: (value: boolean) => void } }).__ossieCapture;
    if (!state || state.nonce !== nonce) return false;
    state.enable(value); return state.enabled === value;
  }, args: [binding.nonce, enabled] });
  if (results.length !== 1 || results[0]?.documentId !== binding.documentId || results[0].frameId !== 0 || results[0].result !== true) throw new CapturePageError("The original page no longer has capture access.");
}
export async function releaseCapturePage(binding: PageBinding | null, keepBadgeLocator = false): Promise<void> {
  const session = chrome.storage?.session;
  const saved = binding ? undefined : await session?.get(badgeTargetKey);
  const target = binding ?? (saved?.[badgeTargetKey] as BadgeTarget | undefined);
  if (!keepBadgeLocator) await session?.remove(badgeTargetKey).catch(() => {});
  if (!target) return;
  await chrome.scripting.executeScript({
    target: { tabId: target.tabId, documentIds: [target.documentId] },
    world: "ISOLATED",
    func: (nonce: string) => {
      const state = (window as unknown as { __ossieCapture?: CapturePageState }).__ossieCapture;
      if (state?.nonce === nonce) state.cleanup();
    },
    args: [target.nonce],
  });
}
async function hideCaptureBadge(binding: PageBinding, hidden: boolean) {
  const results = await chrome.scripting.executeScript({
    target: { tabId: binding.tabId, documentIds: [binding.documentId] },
    world: "ISOLATED",
    func: async (nonce: string, hidden: boolean) => {
      const state = (window as unknown as { __ossieCapture?: CapturePageState }).__ossieCapture;
      if (!state || state.nonce !== nonce) return false;
      await state.hideBadge(hidden);
      return true;
    },
    args: [binding.nonce, hidden],
  });
  const result = results[0];
  if (results.length !== 1 || result?.documentId !== binding.documentId || result.frameId !== 0 || !result.result)
    throw new CapturePageError("The recording badge could not be updated.");
}
export function sameSnapshot(a: PageSnapshot, b: PageSnapshot) {
  return sameViewport(a, b) && a.scroll.x === b.scroll.x && a.scroll.y === b.scroll.y;
}
function sameViewport(a: PageSnapshot, b: PageSnapshot) {
  return a.href === b.href && a.title === b.title && a.viewport.width === b.viewport.width && a.viewport.height === b.viewport.height;
}
export async function capturePagePixels(binding: PageBinding, expected: PageSnapshot, isCurrentEpoch: () => boolean, allowInteractionScroll = false): Promise<string> {
  // A click can scroll the current document as it opens a menu. A workflow
  // can show that result using the same input point in the unchanged viewport.
  const matchesClick = allowInteractionScroll ? sameViewport : sameSnapshot;
  const before = await readCapturePage(binding);
  if (!isCurrentEpoch() || !matchesClick(before, expected)) throw new CapturePageMovedError("The page moved before its screenshot. Capture is paused.");
  try {
    await hideCaptureBadge(binding, true);
    const ready = await readCapturePage(binding);
    if (!isCurrentEpoch() || !matchesClick(before, ready)) throw new CapturePageMovedError("The page moved before its screenshot. Capture is paused.");
    const pixels = await chrome.tabs.captureVisibleTab(binding.windowId, { format: "png" }).catch(error => {
      if (error instanceof Error && error.message.includes("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND"))
        throw new CapturePageRateLimitError("Chrome is still processing screenshots. Try this action again in a moment.");
      throw error;
    });
    const after = await readCapturePage(binding);
    if (!isCurrentEpoch() || !sameSnapshot(ready, after)) throw new CapturePageMovedError("The active page moved while capturing. Its screenshot was discarded.");
    return pixels;
  } catch (error) {
    // Hiding the badge and reading pixels can also race a document swap.
    // Preserve their original error when the same document is still readable.
    if (!(error instanceof CapturePageNavigationError) && !(error instanceof CapturePageMovedError))
      await readCapturePage(binding);
    throw error;
  } finally {
    await hideCaptureBadge(binding, false).catch(() => { /* Original document may have left. */ });
  }
}
