import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test, spyOn } from "bun:test";
import {
  buildCaptureDraft, createId, documentPublicationReadiness, demoPublicationReadiness,
  type DocumentDraft, type DemoDraft, type ProjectLinkTarget,
} from "@ossie/shared";
import { publicationDraftDigest } from "./document-publication-source";
import { readLinkDuplicateTarget } from "./link-duplicate-target";
import type { DemoPublicationRequest } from "./demo-publication-response";

async function fixture(kind: "document" | "demo") {
  const draft = buildCaptureDraft(kind, "Original published title", "Saved summary", [{
    assetId: createId(), width: 800, height: 600, instruction: "Inspect results",
    altText: "Saved results", sourceUrl: null, click: { x: 0.5, y: 0.5 },
  }]).canonical;
  const descriptor: ProjectLinkTarget = {
    content: { id: createId(), projectId: createId(), kind, title: "Current edited Content title" },
    publication: { id: createId(), publishedAt: "2026-10-05T00:00:00.000Z" },
  };
  const counts = kind === "document"
    ? documentPublicationReadiness(draft as DocumentDraft).counts
    : demoPublicationReadiness(draft as DemoDraft).counts;
  const { substantiveBlockCount: _, ...retainedCounts } = counts as typeof counts & { substantiveBlockCount?: number };
  const publication = {
    id: descriptor.publication.id, contentId: descriptor.content.id, projectId: descriptor.content.projectId,
    kind, title: draft.title, summary: draft.summary,
    publishedAt: descriptor.publication.publishedAt, publishedBy: { id: createId(), name: "Peer publisher" },
    source: { generation: 2, revision: 7, draftDigest: await publicationDraftDigest(JSON.stringify(draft)) },
    ...retainedCounts,
  };
  const detail = { publication, draft };
  const calls: { path: string; body: unknown; signal?: AbortSignal }[] = [];
  const request: DemoPublicationRequest = async <T>(path: string, body?: unknown, options?: { signal: AbortSignal }) => {
    calls.push({ path, body, signal: options?.signal });
    return structuredClone(detail) as T;
  };
  return { descriptor, detail, calls, request };
}

test("selected descriptor publish time must match the single immutable detail response", async () => {
  for (const kind of ["document", "demo"] as const) {
    const f = await fixture(kind);
    f.descriptor.publication.publishedAt = "2026-10-04T00:00:00.000Z";
    await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).rejects.toThrow();
    expect(f.calls).toHaveLength(1);
  }
});

test("both kinds read once and preserve distinct current Content and historical Publication titles", async () => {
  for (const kind of ["document", "demo"] as const) {
    const f = await fixture(kind), before = JSON.stringify({ descriptor: f.descriptor, detail: f.detail });
    const verified = await readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request);
    expect(verified.kind).toBe(kind);
    expect(verified.descriptor.content.title).toBe("Current edited Content title");
    expect(verified.publication.title).toBe("Original published title");
    expect(verified.publication.publishedBy.name).toBe("Peer publisher");
    expect(Object.keys(verified).sort()).toEqual(["descriptor", "kind", "publication"]);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.path).toBe(`/api/contents/${f.descriptor.content.id}/publications/${f.descriptor.publication.id}`);
    expect(f.calls[0]!.body).toBeUndefined();
    expect(JSON.stringify({ descriptor: f.descriptor, detail: f.detail })).toBe(before);
    verified.descriptor.content.title = "Changed caller copy";
    verified.publication.publishedBy.name = "Changed caller publisher";
    expect(f.descriptor.content.title).toBe("Current edited Content title");
    expect(f.detail.publication.publishedBy.name).toBe("Peer publisher");
  }
});

test("invalid descriptors fail before any private request", async () => {
  const f = await fixture("document");
  for (const invalid of [
    { ...f.descriptor, draft: {} },
    { ...f.descriptor, content: { ...f.descriptor.content, id: "invalid" } },
    { ...f.descriptor, content: { ...f.descriptor.content, kind: "pdf" } },
    { ...f.descriptor, publication: { ...f.descriptor.publication, publishedAt: "2026-10-05" } },
    Object.assign(Object.create({ private: true }), f.descriptor),
  ]) await expect(readLinkDuplicateTarget(invalid as ProjectLinkTarget, new AbortController().signal, f.request)).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});

test("foreign metadata, mismatched kind and extra detail fields cannot verify a target", async () => {
  for (const kind of ["document", "demo"] as const) {
    for (const corruption of ["id", "contentId", "projectId", "kind", "envelope", "metadata"] as const) {
      const f = await fixture(kind);
      if (["id", "contentId", "projectId"].includes(corruption)) Object.assign(f.detail.publication, { [corruption]: createId() });
      if (corruption === "kind") f.detail.publication.kind = kind === "demo" ? "document" : "demo";
      if (corruption === "envelope") Object.assign(f.detail, { appearance: { preset: "atelier" } });
      if (corruption === "metadata") Object.assign(f.detail.publication, { private: true });
      await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).rejects.toThrow();
      expect(f.calls).toHaveLength(1);
    }
  }
});

test("matching hashes cannot excuse invalid canonical grammar, readiness, counts or metadata text", async () => {
  for (const kind of ["document", "demo"] as const) {
    for (const corruption of ["extra", "duplicate", "not-ready", "counts", "title", "digest", "crop"] as const) {
      if (kind === "document" && corruption === "crop") continue;
      const f = await fixture(kind), draft = f.detail.draft;
      if (corruption === "extra") Object.assign(draft, { hidden: true });
      if (corruption === "title") draft.title = "Different canonical title";
      if (corruption === "digest") draft.summary = "Changed canonical bytes";
      if (corruption === "counts") f.detail.publication.mediaCount++;
      if (draft.kind === "document") {
        if (corruption === "duplicate") draft.sections[0]!.blocks[0]!.id = draft.sections[0]!.id;
        if (corruption === "not-ready") draft.sections[0]!.blocks = [{ id: createId(), type: "divider" }];
      } else {
        const screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
        if (corruption === "duplicate") screen.id = draft.chapters[0]!.id;
        if (corruption === "not-ready") requireGuide(screen.overlays[0]!).destination = { type: "screen", screenId: screen.id };
        if (corruption === "crop") screen.crop = { x: 0, y: 0, width: 1.1, height: 1 };
      }
      if (corruption !== "digest") f.detail.publication.source.draftDigest = await publicationDraftDigest(JSON.stringify(draft));
      await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).rejects.toThrow();
    }
  }
});

test("a supported crop preserves the immutable target while excluded Guide points still fail readiness", async () => {
  const f = await fixture("demo");
  if (f.detail.draft.kind !== "demo") throw Error("Expected Demo fixture");
  const screen = requireScreenshot(f.detail.draft.chapters[0]!.screens[0]!);
  // The saved Guide at (.5, .5) lies on the included bottom-right crop edge.
  screen.crop = { x: 0, y: 0, width: .5, height: .5 };
  f.detail.publication.source.draftDigest = await publicationDraftDigest(JSON.stringify(f.detail.draft));
  const verified = await readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request);
  expect<unknown>(verified.publication).toEqual(f.detail.publication);
  screen.crop.width = .4;
  f.detail.publication.source.draftDigest = await publicationDraftDigest(JSON.stringify(f.detail.draft));
  await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).rejects.toThrow();
});

test("repeated image occurrences derive distinct-original counts rather than trusting metadata", async () => {
  for (const kind of ["document", "demo"] as const) {
    const f = await fixture(kind), draft = f.detail.draft;
    if (draft.kind === "document") {
      const block = structuredClone(draft.sections[0]!.blocks[0]!);
      block.id = createId();
      draft.sections[0]!.blocks.push(block);
      Object.assign(f.detail.publication, { blockCount: 2, stepCount: 2, mediaCount: 1 });
    } else {
      const screen = structuredClone(requireScreenshot(draft.chapters[0]!.screens[0]!));
      screen.id = createId(); screen.overlays[0]!.id = createId();
      draft.chapters[0]!.screens.push(screen);
      Object.assign(f.detail.publication, { screenCount: 2, overlayCount: 2, mediaCount: 1 });
    }
    f.detail.publication.source.draftDigest = await publicationDraftDigest(JSON.stringify(draft));
    expect((await readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).publication.mediaCount).toBe(1);
    f.detail.publication.mediaCount = 2;
    await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal, f.request)).rejects.toThrow();
  }
});

test("deadline settles ignored transport, aborts its signal and ignores late private response", async () => {
  const f = await fixture("document");
  let resolve!: (value: unknown) => void, expire!: () => void, transportSignal: AbortSignal | undefined;
  const request: DemoPublicationRequest = <T>(_path: string, _body?: unknown, options?: { signal: AbortSignal }) => {
    transportSignal = options?.signal;
    return new Promise<T>(done => { resolve = done as (value: unknown) => void; });
  };
  let cancelled = false;
  const pending = readLinkDuplicateTarget(f.descriptor, new AbortController().signal, request, callback => {
    expire = callback; return () => { cancelled = true; };
  });
  expire();
  await expect(pending).rejects.toThrow("timed out");
  expect(transportSignal?.aborted).toBe(true);
  expect(cancelled).toBe(true);
  resolve(f.detail);
  await Promise.resolve();
});

test("cancellation spans pending digest and freezes descriptor, metadata and canonical bytes before awaiting", async () => {
  for (const kind of ["document", "demo"] as const) {
    const f = await fixture(kind);
    const next = await fixture(kind);
    const expected = structuredClone(f.detail.publication);
    let entered!: () => void, resolve!: (bytes: ArrayBuffer) => void;
    const hashing = new Promise<void>(done => { entered = done; });
    const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
    let digestBytes!: ArrayBuffer;
    const digest = spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, data) => {
      digestBytes = await originalDigest(algorithm, data);
      entered();
      return new Promise<ArrayBuffer>(done => { resolve = done; });
    });
    try {
      const request: DemoPublicationRequest = async <T>() => f.detail as T;
      const active = new AbortController();
      const read = readLinkDuplicateTarget(f.descriptor, active.signal, request);
      await hashing;
      f.descriptor.content.title = "Caller changed descriptor";
      f.detail.publication.publishedBy.name = "Caller changed publisher";
      f.detail.draft.summary = "Caller changed canonical bytes";
      resolve(digestBytes);
      const result = await read;
      expect(JSON.stringify(result.publication)).toBe(JSON.stringify(expected));
      expect(result.descriptor.content.title).toBe("Current edited Content title");

      let enteredAgain!: () => void;
      const hashingAgain = new Promise<void>(done => { enteredAgain = done; });
      digest.mockImplementation(() => { enteredAgain(); return new Promise<ArrayBuffer>(done => { resolve = done; }); });
      let expire!: () => void;
      const cancel = new AbortController(), pending = readLinkDuplicateTarget(next.descriptor, cancel.signal, next.request, callback => {
        expire = callback; return () => {};
      });
      await hashingAgain;
      expire();
      await expect(pending).rejects.toThrow();
      expect(cancel.signal.aborted).toBe(false);
      expect(next.calls[0]!.signal?.aborted).toBe(true);
      resolve(new ArrayBuffer(32));
    } finally { digest.mockRestore(); }
  }
});

test("an already-cancelled read never fetches selected private bytes", async () => {
  const f = await fixture("demo"), controller = new AbortController();
  controller.abort();
  await expect(readLinkDuplicateTarget(f.descriptor, controller.signal, f.request)).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});

test("default transport bounds actual response streams and sends only the selected same-origin GET", async () => {
  const f = await fixture("document");
  const encoded = new TextEncoder().encode(JSON.stringify(f.detail));
  const padding = new Uint8Array(4 * 1024 * 1024).fill(32);
  for (const advertised of [false, true]) {
    let cancelled = false, part = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(part++ === 0 ? encoded : padding); },
      cancel() { cancelled = true; },
    });
    const calls: { input: RequestInfo | URL; options?: RequestInit }[] = [];
    const implementation = Object.assign(async (
      input: Parameters<typeof globalThis.fetch>[0], options?: Parameters<typeof globalThis.fetch>[1],
    ) => {
      calls.push({ input, options });
      return new Response(body, { headers: {
        "Content-Type": "application/json",
        ...(advertised ? { "Content-Length": String(encoded.byteLength + padding.byteLength) } : {}),
      } });
    }, { preconnect: globalThis.fetch.preconnect });
    const fetch = spyOn(globalThis, "fetch").mockImplementation(implementation);
    try {
      await expect(readLinkDuplicateTarget(f.descriptor, new AbortController().signal)).rejects.toThrow();
      expect(cancelled).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.input).toBe(`/api/contents/${f.descriptor.content.id}/publications/${f.descriptor.publication.id}`);
      expect(calls[0]!.options?.method).toBe("GET");
      expect(calls[0]!.options?.credentials).toBe("same-origin");
      expect(calls[0]!.options?.cache).toBe("no-store");
      expect(calls[0]!.options?.redirect).toBe("error");
    } finally { fetch.mockRestore(); }
  }
});
