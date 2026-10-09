import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import { buildBlankDraft, createId, type DemoDraft, type DocumentDraft } from "@ossie/shared";
import { PublicLinkReaderController, validatePublicLinkPayload } from "./public-link-reader";
function demo() {
  const draft: DemoDraft = { schemaVersion: 1, kind: "demo", title: "Workspace walkthrough", summary: "Create a workspace", cover: null,
    chapters: [{ id: createId(), title: "Create", screens: [{ id: createId(), title: "Workspace", assetId: createId(), altText: "Workspace page", width: 800, height: 600, fit: "contain",
      overlays: [{ id: createId(), type: "guide", title: "Finish", body: "", accessibleText: "Finish walkthrough", point: { x: .5, y: .5 }, trigger: "click", enabled: true, destination: { type: "finish" } }] }] }] };
  return { kind: "demo" as const, draft, publicationTheme: "ossie-pop" as const, publicationFontPair: "ossie-pop" as const };
}
function documentPayload() {
  const draft = buildBlankDraft("document", "Instructions", "").canonical as DocumentDraft;
  draft.sections[0]!.blocks = [{ id: createId(), type: "header", title: "Start here" }];
  return { kind: "document" as const, draft, publicationTheme: "ossie-pop" as const, publicationFontPair: "ossie-pop" as const };
}
const ok = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
const privatePath = "/api/contents/01K6M000000000000000000001/links/01K6M000000000000000000002/demo-preview";
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
function scheduler() { let expire = () => {}; let cancelled = 0; return { factory: (callback: () => void) => { expire = callback; return () => { cancelled++; }; }, expire: () => expire(), cancelled: () => cancelled }; }

test("private Demo preview policy requires the exact fixed route before issuing any request", () => {
  for (const path of ["/public", `${privatePath}?embed=1`, `${privatePath}/media`, `${privatePath}/`, `https://other.invalid${privatePath}`,
    privatePath.replace("01K6M", "01k6m"), privatePath.replace("01K6M", "81K6M"), privatePath.replace("demo-preview", "preview")])
    expect(() => new PublicLinkReaderController(path, () => {}, undefined, undefined, "private-demo-preview")).toThrow();
  const controller = new PublicLinkReaderController(privatePath, () => {}, undefined, undefined, "private-demo-preview"); controller.dispose();
});

test("private preview sends only same-origin credentials and cannot install a valid Document copy", async () => {
  let options: RequestInit | undefined, calls = 0;
  const controller = new PublicLinkReaderController(privatePath, () => {}, async (_url, init) => { options = init; return ok(++calls === 1 ? documentPayload() : demo()); }, undefined, "private-demo-preview");
  await controller.refresh(); expect(options?.credentials).toBe("same-origin"); expect(options?.redirect).toBe("error");
  expect(controller.view.payload).toBeNull(); expect(controller.view.verified).toBe(false); expect(controller.view.error).toBeTruthy();
  await controller.refresh(); expect(controller.view.payload?.kind).toBe("demo"); expect(controller.view.verified).toBe(true); controller.dispose();
});

test("private authority headers clear confirmed Demo context before stalled or malformed bodies", async () => {
  for (const status of [401, 403, 404, 410]) {
    let calls = 0, cancelled = 0;
    const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("private detail")); }, cancel() { cancelled++; } });
    const controller = new PublicLinkReaderController(privatePath, () => {}, async () => ++calls === 1 ? ok(demo()) : new Response(body, { status }), undefined, "private-demo-preview");
    await controller.refresh(); expect(controller.view.payload?.kind).toBe("demo"); await controller.refresh();
    expect(controller.view.payload).toBeNull(); expect(controller.view.unavailable).toBe(true); expect(controller.view.verified).toBe(false); expect(controller.view.error).toBe(""); expect(cancelled).toBe(1); controller.dispose();
  }
});

test("neutral payload accepts retained contained crop but rejects private fields, broken navigation and unsafe projections", () => {
  for (const value of [demo(), documentPayload()]) expect(validatePublicLinkPayload(value)).toEqual(value);
  const value = demo(), cropped = structuredClone(value), broken = structuredClone(value);
  requireScreenshot(cropped.draft.chapters[0]!.screens[0]!).crop = { x: .1, y: .1, width: .7, height: .7 };
  expect(validatePublicLinkPayload(cropped)).toEqual(cropped);
  const unsafe=structuredClone(value),screen=requireScreenshot(unsafe.draft.chapters[0]!.screens[0]!);screen.crop={x:0,y:0,width:1e-14,height:1};requireGuide(screen.overlays[0]!).point={x:5e-15,y:.5};
  requireGuide(requireScreenshot(broken.draft.chapters[0]!.screens[0]!).overlays[0]!).destination = { type: "screen", screenId: createId() };
  for (const bad of [unsafe, broken, { ...value, publishedBy: "private" }, { ...value, kind: "document" },
    { ...value, publicationTheme: "uploaded" }, { ...value, publicationFontPair: undefined },
    Object.assign(Object.create({ canRead: true }), value)]) expect(() => validatePublicLinkPayload(bad)).toThrow();
});

test("refresh withholds verification, preserves immutable draft identity and accepts only mutable appearance", async () => {
  const value = demo(), delayed = deferred<Response>(); let calls = 0;
  const changed = structuredClone(value); changed.draft.title = "Retargeted copy";
  const controller = new PublicLinkReaderController("/public", () => {}, async () => ++calls === 1 ? ok(value) : calls === 2 ? delayed.promise : calls === 3 ? ok(changed) : ok(documentPayload()));
  await controller.refresh(); const original = controller.view.payload!.draft;
  const refreshing = controller.refresh(); expect(controller.view.verified).toBe(false); expect(controller.view.payload!.draft).toBe(original);
  delayed.resolve(ok({ ...value, publicationTheme: "atelier", publicationFontPair: "atelier" })); await refreshing;
  expect(controller.view.payload!.draft).toBe(original); expect(controller.view.payload!.publicationTheme).toBe("atelier"); expect(controller.view.verified).toBe(true);
  await controller.refresh(); expect(controller.view.payload!.draft).toBe(original); expect(controller.view.error).toBeTruthy(); expect(controller.view.verified).toBe(false);
  await controller.refresh(); expect(controller.view.payload!.kind).toBe("demo"); expect(controller.view.error).toBeTruthy(); controller.dispose();
});

test("known404 clears a prior copy before its stalled body while transient403 retains unverified context", async () => {
  let calls = 0, cancelled = 0;
  const stalled = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("partial")); }, cancel() { cancelled++; } }), { status: 404 });
  const controller = new PublicLinkReaderController("/public", () => {}, async () => ++calls === 1 ? ok(demo()) : calls === 2 ? new Response("", { status: 403 }) : stalled);
  await controller.refresh(); await controller.refresh(); expect(controller.view.payload).not.toBeNull(); expect(controller.view.unavailable).toBe(false); expect(controller.view.verified).toBe(false);
  await controller.refresh(); expect(controller.view.payload).toBeNull(); expect(controller.view.unavailable).toBe(true); expect(cancelled).toBe(1); controller.dispose();
});

test("temporary absence clears display but cannot allow a fixed public route to retarget a different immutable copy", async () => {
  const value = demo(), retarget = structuredClone(value); retarget.draft.title = "Different Publication"; let calls = 0;
  const controller = new PublicLinkReaderController("/public", () => {}, async () => ++calls === 1 ? ok(value) : calls === 2 ? new Response("", { status: 404 }) : calls === 3 ? ok(retarget) : ok(value));
  await controller.refresh(); await controller.refresh(); await controller.refresh();
  expect(controller.view.payload).toBeNull(); expect(controller.view.verified).toBe(false); expect(controller.view.error).toBeTruthy();
  await controller.refresh(); expect(controller.view.payload?.draft).toEqual(value.draft); expect(controller.view.verified).toBe(true); controller.dispose();
});

test("required media rechecks queue one follow-up and disposal cancels that queue", async () => {
  const delayed = deferred<Response>(); let calls = 0;
  const controller = new PublicLinkReaderController("/public", () => {}, async () => ++calls === 1 ? delayed.promise : new Response("", { status: 404 }));
  const pending = controller.refresh(); controller.refresh(true); controller.refresh(true); await Promise.resolve(); expect(calls).toBe(1);
  delayed.resolve(ok(demo())); await pending; await new Promise(resolve => setTimeout(resolve, 0));
  expect(calls).toBe(2); expect(controller.view.unavailable).toBe(true); controller.dispose();
  const ignored = deferred<Response>(); const disposed = new PublicLinkReaderController("/other", () => {}, async () => { calls++; return ignored.promise; });
  const read = disposed.refresh(); disposed.refresh(true); await Promise.resolve(); disposed.dispose(); await read;
  ignored.resolve(ok(demo())); await Promise.resolve(); expect(calls).toBe(3);
});

test("deadline settles ignored transport, cancels its signal, ignores late data and allows explicit retry", async () => {
  const clock = scheduler(), late = deferred<Response>(); let signal: AbortSignal | undefined, calls = 0, updates = 0;
  const controller = new PublicLinkReaderController("/public", () => { updates++; }, async (_url: RequestInfo | URL, init?: RequestInit) => { signal = init?.signal as AbortSignal; return ++calls === 1 ? late.promise : ok(demo()); }, clock.factory);
  const pending = controller.refresh(); await Promise.resolve(); clock.expire(); await pending;
  expect(signal?.aborted).toBe(true); expect(controller.view.payload).toBeNull(); expect(controller.view.error).toBeTruthy();
  const count = updates; late.resolve(ok(demo())); await Promise.resolve(); await Promise.resolve(); expect(updates).toBe(count);
  await controller.refresh(); expect(controller.view.verified).toBe(true); expect(clock.cancelled()).toBe(2); controller.dispose();
});

test("stalled stream deadline and disposal settle without late notifications, while reentrant refresh stays one read", async () => {
  const clock = scheduler(); let cancelled = 0, calls = 0, updates = 0;
  const stream = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"kind":')); }, cancel() { cancelled++; } }), { headers: { "Content-Type": "application/json" } });
  let controller: PublicLinkReaderController;
  controller = new PublicLinkReaderController("/public", () => { updates++; if (controller.view.loading) void controller.refresh(); }, async () => { calls++; return stream; }, clock.factory);
  const pending = controller.refresh(); await Promise.resolve(); await Promise.resolve(); clock.expire(); await pending;
  expect(calls).toBe(1); expect(cancelled).toBe(1); expect(controller.view.error).toBeTruthy();
  const ignored = deferred<Response>(); const other = new PublicLinkReaderController("/other", () => { updates++; }, async () => ignored.promise, clock.factory);
  const read = other.refresh(); await Promise.resolve(); const count = updates; other.dispose(); await read;
  ignored.resolve(ok(documentPayload())); await Promise.resolve(); expect(updates).toBe(count); expect(other.view.payload).toBeNull(); controller.dispose();
});

test("default fetch has native receiver and anonymous bounded strict JSON transport", async () => {
  const original = globalThis.fetch; let receiver: unknown, options: RequestInit | undefined, response = ok(demo());
  try {
    globalThis.fetch = Object.assign(async function(this: unknown, _url: RequestInfo | URL, init?: RequestInit) { receiver = this; options = init; return response; }, { preconnect: original.preconnect }) as typeof fetch;
    const controller = new PublicLinkReaderController("/public", () => {}); await controller.refresh();
    expect(receiver).toBe(globalThis); expect(options?.credentials).toBe("omit"); expect(options?.cache).toBe("no-store"); expect(options?.redirect).toBe("error"); expect(controller.view.verified).toBe(true);
    for (const bad of [new Response("{}", { headers: { "Content-Type": "text/html" } }),
      new Response(new Uint8Array([0xc3, 0x28]), { headers: { "Content-Type": "application/json" } }),
      new Response("{}", { headers: { "Content-Type": "application/json", "Content-Length": String(4 * 1024 * 1024 + 1) } }),
      new Response(new Uint8Array(4 * 1024 * 1024 + 1), { headers: { "Content-Type": "application/json" } }),
      Object.defineProperty(ok(demo()), "redirected", { value: true })]) {
      response = bad; await controller.refresh(); expect(controller.view.error).toBeTruthy(); expect(controller.view.verified).toBe(false); expect(controller.view.payload?.kind).toBe("demo");
    }
    controller.dispose();
  } finally { globalThis.fetch = original; }
});
