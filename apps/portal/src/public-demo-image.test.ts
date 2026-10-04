import { expect, test } from "bun:test";
import { ApiError } from "./api";
import { publicDemoImageUrl, readPublicDemoImage } from "./public-demo-image";
import * as images from "./public-demo-image";
const base = "/api/public/links/ossie-team/product-team/workspace-tour/media";
const privateBase = "/api/contents/01K6M000000000000000000002/links/01K6M000000000000000000003/demo-preview/media";
const screen = { assetId: "01K6M000000000000000000001", width: 800, height: 600 };
const asset = { id: screen.assetId, mimeType: "image/png", width: 800, height: 600 };
const ok = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
function scheduler() { let expire = () => {}, cancelled = 0; return { factory: (callback: () => void) => { expire = callback; return () => { cancelled++; }; }, expire: () => expire(), cancelled: () => cancelled }; }

test("private preview media has an explicit exact-route helper and cannot swap public credentials policies", async () => {
  expect(typeof images.readPrivateDemoPreviewImage).toBe("function");
  let calls = 0, options: RequestInit | undefined, path: RequestInfo | URL | undefined;
  const transport = async (url: RequestInfo | URL, init?: RequestInit) => { calls++; path = url; options = init; return ok({ asset }); };
  expect(await images.readPrivateDemoPreviewImage(privateBase, screen, undefined, transport)).toEqual(asset);
  expect(path).toBe(`${privateBase}/${screen.assetId}`); expect(options?.credentials).toBe("same-origin"); expect(options?.redirect).toBe("error"); expect(options?.cache).toBe("no-store");
  expect(images.privateDemoPreviewImageUrl(privateBase, screen.assetId, "image/gif", 2)).toBe(`${privateBase}/${screen.assetId}/thumbnail?readerRetry=2`);
  expect(images.privateDemoPreviewImageUrl(privateBase, screen.assetId, "image/png", 0)).toBe(`${privateBase}/${screen.assetId}/original?readerRetry=0`);
  for (const bad of [base, `${privateBase}/`, `${privateBase}?embed=1`, `https://other.invalid${privateBase}`, privateBase.replace("01K6M", "01k6m"), privateBase.replace("01K6M", "81K6M"), privateBase.replace("demo-preview", "preview")]) {
    await expect(images.readPrivateDemoPreviewImage(bad, screen, undefined, transport)).rejects.toThrow();
    expect(() => images.privateDemoPreviewImageUrl(bad, screen.assetId, "image/png", 0)).toThrow();
  }
  await expect(readPublicDemoImage(privateBase, screen, undefined, transport)).rejects.toThrow(); expect(calls).toBe(1);
  expect(() => publicDemoImageUrl(privateBase, screen.assetId, "image/png", 0)).toThrow();
});

test("private preview reduced metadata rejects foreign details and preserves known authority despite stalled bodies", async () => {
  for (const bad of [{ asset: { ...asset, width: 801 } }, { asset: { ...asset, projectId: "private-library" } }, { asset: { ...asset, mimeType: "image/svg+xml" } }, { asset: { ...asset, id: "01K6M000000000000000000002" } }])
    await expect(images.readPrivateDemoPreviewImage(privateBase, screen, undefined, async () => ok(bad))).rejects.toThrow();
  for (const status of [401, 403, 404, 410]) {
    let cancelled = 0;
    const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("private detail")); }, cancel() { cancelled++; } }), { status });
    try { await images.readPrivateDemoPreviewImage(privateBase, screen, undefined, async () => response); throw Error("Unexpected acceptance"); }
    catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); expect((error as Error).message).not.toContain("private detail"); }
    expect(cancelled).toBe(1);
  }
});

test("private preview deadline/abort and byte ceiling settle without accepting stale metadata", async () => {
  const clock = scheduler(), late = deferred<Response>(); let signal: AbortSignal | undefined;
  const pending = images.readPrivateDemoPreviewImage(privateBase, screen, undefined, async (_url, init) => { signal = init?.signal as AbortSignal; return late.promise; }, clock.factory);
  clock.expire(); await expect(pending).rejects.toThrow(); expect(signal?.aborted).toBe(true); late.resolve(ok({ asset }));
  const abort = new AbortController(), response = deferred<Response>();
  const disposed = images.readPrivateDemoPreviewImage(privateBase, screen, { signal: abort.signal }, async () => response.promise, clock.factory);
  abort.abort(); await expect(disposed).rejects.toThrow(); response.resolve(ok({ asset }));
  await expect(images.readPrivateDemoPreviewImage(privateBase, screen, undefined, async () => new Response(new Uint8Array(16385), { headers: { "Content-Type": "application/json" } }))).rejects.toThrow();
});

test("public image URLs are literal Link-scoped paths and static GIF thumbnails with bounded retry integers", () => {
  expect(publicDemoImageUrl(base, screen.assetId, "image/png", 2)).toBe(`${base}/${screen.assetId}/original?readerRetry=2`);
  expect(publicDemoImageUrl(base, screen.assetId, "image/gif", 0)).toBe(`${base}/${screen.assetId}/thumbnail?readerRetry=0`);
  for (const badBase of ["/api/projects/private/media", `${base}/`, `${base}?query=yes`, base.replace("ossie-team", "bad--slug"), `https://other.invalid${base}`, base.replace("product-team", "%70roduct-team")])
    expect(() => publicDemoImageUrl(badBase, screen.assetId, "image/png", 0)).toThrow();
  for (const [id, mime, retry] of [[screen.assetId.toLowerCase(), "image/png", 0], [screen.assetId, "image/svg+xml", 0], [screen.assetId, "image/png", -1], [screen.assetId, "image/png", 1.5]] as const)
    expect(() => publicDemoImageUrl(base, id, mime, retry)).toThrow();
});

test("reduced metadata binds the exact original ID/dimensions and accepts only supported image MIME", async () => {
  for (const mimeType of ["image/png", "image/jpeg", "image/webp", "image/gif"]) expect(await readPublicDemoImage(base, screen, undefined, async () => ok({ asset: { ...asset, mimeType } }))).toEqual({ ...asset, mimeType });
  for (const bad of [{}, { asset: null }, { asset: { ...asset, id: "01K6M000000000000000000002" } }, { asset: { ...asset, width: 801 } },
    { asset: { ...asset, height: 0 } }, { asset: { ...asset, mimeType: "image/svg+xml" } }, { asset: { ...asset, projectId: "private" } },
    { asset, publishedBy: "private" }, { asset: { ...asset, id: asset.id.toLowerCase() } }])
    await expect(readPublicDemoImage(base, screen, undefined, async () => ok(bad))).rejects.toThrow();
});

test("known404 metadata denial survives stalled body and does not expose error text", async () => {
  let cancelled = 0;
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("private server detail")); }, cancel() { cancelled++; } }), { status: 404 });
  try { await readPublicDemoImage(base, screen, undefined, async () => response); throw new Error("Unexpected image acceptance"); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(404); expect((error as Error).message).not.toContain("private server detail"); }
  expect(cancelled).toBe(1);
});

test("deadline settles ignored transport and disposes its late response body", async () => {
  const clock = scheduler(), late = deferred<Response>(); let signal: AbortSignal | undefined, cancelled = 0;
  const pending = readPublicDemoImage(base, screen, undefined, async (_url: RequestInfo | URL, init?: RequestInit) => { signal = init?.signal as AbortSignal; return late.promise; }, clock.factory);
  clock.expire(); await expect(pending).rejects.toThrow(); expect(signal?.aborted).toBe(true); expect(clock.cancelled()).toBe(1);
  late.resolve(new Response(new ReadableStream({ cancel() { cancelled++; } }), { headers: { "Content-Type": "application/json" } }));
  await Promise.resolve(); await Promise.resolve(); expect(cancelled).toBe(1);
});

test("external disposal and stream deadline cancel pending reads without waiting for ignored cancellation", async () => {
  const clock = scheduler(); let cancelled = 0;
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"asset":')); }, cancel() { cancelled++; return new Promise(() => {}); } }), { headers: { "Content-Type": "application/json" } });
  const pending = readPublicDemoImage(base, screen, undefined, async () => response, clock.factory);
  await Promise.resolve(); await Promise.resolve(); clock.expire(); await expect(pending).rejects.toThrow(); expect(cancelled).toBe(1);
  const abort = new AbortController(), late = deferred<Response>(); let signal: AbortSignal | undefined;
  const disposed = readPublicDemoImage(base, screen, { signal: abort.signal }, async (_url: RequestInfo | URL, init?: RequestInit) => { signal = init?.signal as AbortSignal; return late.promise; }, clock.factory);
  abort.abort(); await expect(disposed).rejects.toThrow(); expect(signal?.aborted).toBe(true); late.resolve(ok({ asset }));
});

test("default transport uses native fetch receiver, anonymous credentials and strict bounded JSON decoding", async () => {
  const original = globalThis.fetch; let receiver: unknown, options: RequestInit | undefined, path: RequestInfo | URL | undefined, response = ok({ asset });
  try {
    globalThis.fetch = Object.assign(async function(this: unknown, url: RequestInfo | URL, init?: RequestInit) { receiver = this; path = url; options = init; return response; }, { preconnect: original.preconnect }) as typeof fetch;
    expect(await readPublicDemoImage(base, screen)).toEqual(asset); expect(receiver).toBe(globalThis); expect(path).toBe(`${base}/${screen.assetId}`);
    expect(options?.credentials).toBe("omit"); expect(options?.cache).toBe("no-store"); expect(options?.redirect).toBe("error");
    for (const bad of [new Response("{}", { headers: { "Content-Type": "text/html" } }),
      new Response(new Uint8Array([0xc3, 0x28]), { headers: { "Content-Type": "application/json" } }),
      new Response("{}", { headers: { "Content-Type": "application/json", "Content-Length": String(16385) } }),
      new Response(new Uint8Array(16385), { headers: { "Content-Type": "application/json" } }),
      Object.defineProperty(ok({ asset }), "redirected", { value: true })]) { response = bad; await expect(readPublicDemoImage(base, screen)).rejects.toThrow(); }
  } finally { globalThis.fetch = original; }
});
