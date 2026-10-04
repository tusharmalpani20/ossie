import { expect, test, spyOn } from "bun:test";
import { createId, type DocumentLinkCreateProposal } from "@ossie/shared";
import { LinkDuplicateController, type LinkDuplicateTarget } from "./link-duplicate-controller";
import { createLinkDuplicateRequest } from "./link-duplicate-request";
import type { DemoPublicationRequest } from "./demo-publication-response";
import { ApiError } from "./api";

test("a stalled Create deadline preserves unknown UUID and only exact GET may recover it", async () => {
  const target: LinkDuplicateTarget = {
    projectId: createId(), contentId: createId(), kind: "document", publicationId: createId(),
  };
  const other: LinkDuplicateTarget = { ...target, kind: "demo", contentId: createId(), publicationId: createId() };
  const proposal: DocumentLinkCreateProposal = {
    publicationId: target.publicationId, name: "New independent reference", slug: "reference-copy", expiresAt: null,
  };
  const calls: { path: string; body: unknown; signal?: AbortSignal }[] = [];
  let expire!: () => void;
  let recover = false, manage = true;
  const transport: DemoPublicationRequest = <T>(path: string, body?: unknown, options?: { signal: AbortSignal }) => {
    calls.push({ path, body, signal: options?.signal });
    if (recover) return Promise.resolve({ operation: {
      operationId: path.split("/").at(-1), action: "create", link: {
        id: createId(), contentId: target.contentId, projectId: target.projectId,
        publicationId: target.publicationId, kind: target.kind, name: proposal.name, slug: proposal.slug,
        path: { organizationSlug: "research-team", projectSlug: "references", linkSlug: proposal.slug },
        createdAt: "2026-10-05T00:00:00.000Z", createdBy: { id: createId(), name: "Owner" },
        expiresAt: null, revokedAt: null, revision: 1,
      },
    } } as T);
    return new Promise<T>(() => {});
  };
  const request = createLinkDuplicateRequest(transport, callback => { expire = callback; return () => {}; });
  const runtime = new LinkDuplicateController(target.projectId, {
    canRead: () => true, canManage: () => manage, online: () => true,
  }, () => {}, request);
  runtime.choose(target);
  const pending = runtime.create(proposal);
  expire();
  // A non-cooperative transport must not leave the visible mutation pending.
  await Promise.race([pending, new Promise(resolve => setTimeout(resolve, 25))]);
  expect(runtime.snapshot.view?.phase).toBe("unknown");
  expect(runtime.choose(other)).toBe(false);
  expect(calls[0]!.signal?.aborted).toBe(true);
  const originalPath = calls[0]!.path;
  manage = false;
  runtime.contextChanged();
  const checking = runtime.check();
  expire();
  expect(await checking).toBeNull();
  expect(runtime.snapshot.view?.phase).toBe("unknown");
  expect(runtime.choose(other)).toBe(false);
  recover = true;
  const result = await runtime.check();
  expect(result?.operationId).toBe(originalPath.split("/").at(-1)!);
  expect(runtime.snapshot.view?.phase).toBe("confirmed");
  expect(runtime.snapshot.view?.managementDenied).toBe(true);
  expect(calls.map(({ path, body }) => ({ path, body }))).toEqual([
    { path: originalPath, body: proposal },
    { path: originalPath, body: undefined },
    { path: originalPath, body: undefined },
  ]);
});

test("deadline errors have unknown status while fresh HTTP denials preserve their authority", async () => {
  let expire!: () => void, cancelled = 0;
  const hanging: DemoPublicationRequest = <T>() => new Promise<T>(() => {});
  const request = createLinkDuplicateRequest(hanging, callback => {
    expire = callback; return () => { cancelled++; };
  });
  const pending = request("/api/contents/synthetic/link-operations/attempt", {});
  expire();
  try { await pending; throw Error("Expected request timeout"); }
  catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
  }
  expect(cancelled).toBe(1);
  for (const status of [401, 403, 404]) {
    const transport: DemoPublicationRequest = async () => { throw new ApiError("Unavailable", status); };
    const definite = createLinkDuplicateRequest(transport, () => () => { cancelled++; });
    try { await definite("/api/contents/synthetic/link-operations/attempt"); throw Error("Expected denial"); }
    catch (error) { expect((error as ApiError).status).toBe(status); }
  }
  expect(cancelled).toBe(4);
});

test("default transport timeout cancels a stalled response body and keeps POST unknown", async () => {
  let expire!: () => void, started!: () => void, cancelled = false;
  const reading = new Promise<void>(resolve => { started = resolve; });
  const body = new ReadableStream<Uint8Array>({
    pull() { started(); return new Promise<void>(() => {}); },
    cancel() { cancelled = true; },
  });
  let options: RequestInit | undefined;
  const implementation = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
    options = init;
    return new Response(body, { headers: { "Content-Type": "application/json" } });
  }, { preconnect: globalThis.fetch.preconnect });
  const fetch = spyOn(globalThis, "fetch").mockImplementation(implementation);
  try {
    const request = createLinkDuplicateRequest(undefined, callback => { expire = callback; return () => {}; });
    const pending = request("/api/contents/synthetic/link-operations/attempt", { name: "Reviewed" });
    await reading;
    expire();
    await expect(pending).rejects.toBeInstanceOf(ApiError);
    expect((options?.signal as AbortSignal).aborted).toBe(true);
    for (let i = 0; i < 10 && !cancelled; i++) await Promise.resolve();
    expect(cancelled).toBe(true);
    expect(options?.method).toBe("POST");
    expect(options?.credentials).toBe("same-origin");
    expect(options?.cache).toBe("no-store");
  } finally { fetch.mockRestore(); }
});

test("fresh denial headers are authoritative without reading a stalled error body", async () => {
  for (const status of [401, 403, 404]) {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    const implementation = Object.assign(async () => new Response(body, { status }), {
      preconnect: globalThis.fetch.preconnect,
    });
    const fetch = spyOn(globalThis, "fetch").mockImplementation(implementation);
    try {
      const request = createLinkDuplicateRequest();
      try { await request("/api/contents/synthetic/link-operations/attempt", {}); throw Error("Expected denial"); }
      catch (error) { expect((error as ApiError).status).toBe(status); }
      expect(cancelled).toBe(true);
    } finally { fetch.mockRestore(); }
  }
});
