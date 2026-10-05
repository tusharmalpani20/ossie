import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft, createId, createDocumentGif, removeDocumentGif,
  canonicalInitialDocumentGif, decodeDraft, duplicateDocumentBlock,
  type DocumentBlockPlacement, type DocumentGifProposal, type DocumentGifStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftGifController } from "./draft-gif-controller";

const input = { assetId: createId(), altText: "References panel opens" };
async function gifDigest(id: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentGif(id, input)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const placement: DocumentBlockPlacement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  const content = { id: createId(), projectId: createId(), kind: "document" as const, title: "Guide", generation: 1, revision: 1 };
  const gifId = createId();
  const current = () => ({ content, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function created(id: string, generation = 1, revision = 2): Promise<DocumentGifStatus> {
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      createDocumentGif(copy, gifId, input, placement, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(copy));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { ...content, generation, revision }, draft,
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId: id, action: "create", gifId, placement, gifDigest: await gifDigest(gifId), sourceOperationId: null, generation: 1, revision: 2 }
      };
    } finally { copy.destroy(); }
  }
  return { doc, placement, content, gifId, current, created };
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(predicate()).toBe(true);
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, allowed = () => true, authority = async () => { }, olderGeneration = () => { }) {
  return new DraftGifController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => { }, authority, allowed, async () => { }, request, () => { }, allowed, olderGeneration);
}

test("lost GIF insertion response checks the exact UUID without another POST, including a newer generation", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let id = "", posts = 0, checks = 0;
    const paths: string[] = [];
    const request = (async (path: string, body?: DocumentGifProposal) => {
      paths.push(path);
      if (path.endsWith(f.content.id)) return f.current();
      if (body) { posts++; id = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
      checks++;
      return f.created(id, generation);
    }) as typeof api;
    const c = controller(f, request);
    const before = Y.encodeStateAsUpdate(f.doc);
    try {
      const pending = c.create(input, f.placement).catch(reason => reason);
      await until(() => c.view.unknown);
      await c.check();
      const outcome = await pending;
      if (generation === 2) expect(outcome.message).toContain("confirmed in an earlier Draft");
      else expect(outcome.gifId).toBe(f.gifId);
      expect(posts).toBe(1); expect(checks).toBe(1);
      expect(paths.at(-1)).toBe(`/api/contents/${f.content.id}/gif-operations/${id}?generation=1`);
      if (generation === 2) expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      else expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks.0.type", "gif");
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("authoritative absent GIF operation stops for fresh review without replay", async () => {
  const f = fixture(); let posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; throw new ApiError("Lost response"); }
    return f.current();
  }) as typeof api;
  const c = controller(f, request);
  try {
    const pending = c.create(input, f.placement).catch(reason => reason);
    await until(() => c.view.unknown); await c.check();
    expect(await pending).toBeInstanceOf(Error);
    expect(posts).toBe(1); expect(c.view.unknown).toBe(false); expect(c.view.conflict).toBe(true);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Gif receipt immutable digest, exact gap and null source bind newer and earlier-generation results", async () => {
  for (const generation of [1, 2]) for (const malformed of ["digest", "gap", "source", "revision"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.created(path.split("/").at(-1)!, generation, 3);
      if (malformed === "digest") value.operation!.gifDigest = "0".repeat(64);
      if (malformed === "gap") value.operation!.placement = { ...f.placement, previousBlockId: createId() };
      if (malformed === "source") value.operation!.sourceOperationId = crypto.randomUUID();
      if (malformed === "revision") value.operation!.revision = 3;
      return value;
    }) as typeof api;
    const c = controller(f, request);
    const pending = c.create(input, f.placement).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("same-revision GIF inverse validates the retained full initial payload", async () => {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, input, f.placement, {});
  const initialDigest = await gifDigest(f.gifId);
  const entry = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "create" as const,
    gifId: f.gifId, placement: f.placement, generation: 1, revision: 2, gifDigest: initialDigest
  };
  const before = Y.encodeStateAsUpdate(f.doc);
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 2 } };
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, before);
      removeDocumentGif(copy, f.gifId, f.placement, {});
      const block = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.gifId)!;
      block.set("title", "Unexpected GIF field");
      const draft = f.current().draft;
      if (draft.kind !== "document") throw new Error();
      return {
        content: { ...f.content, revision: 3 }, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { ...entry, operationId: path.split("/").at(-1)!, sourceOperationId: entry.sourceOperationId, action: "remove", revision: 3 }
      };
    } finally { copy.destroy(); }
  }) as typeof api;
  const c = controller(f, request);
  const pending = c.inverse(entry, "undo", entry.operationId).catch(reason => reason);
  try {
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { c.destroy(); await pending; f.doc.destroy(); }
});

test("an earlier-generation receipt cannot register insertion while fresh authority is deferred", async () => {
  const f = fixture();
  const { ActorDraftUndo } = await import("@ossie/shared");
  const { DraftSessionHistory } = await import("./draft-session-history");
  const { createDraftCreationActions } = await import("./draft-creation-actions");
  const actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => { });
  let release = () => { }, reading = false;
  const authority = () => { reading = true; return new Promise<void>(resolve => { release = resolve; }); };
  const request = (async (path: string) => path.endsWith(f.content.id) ? f.current() : f.created(path.split("/").at(-1)!, 2)) as typeof api;
  let stale = false;
  const c = controller(f, request, () => true, authority, () => { stale = true; });
  const idle = { view: { pending: false, unknown: false, conflict: false, error: "" } };
  const room = {
    denied: false, stale: false, undo: actor, history, gifs: c, dividers: idle,
    headers: idle, texts: idle, steps: idle, callouts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => room) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = createDraftCreationActions(getRoom).createGif(input, f.placement).catch(reason => reason);
    await until(() => reading);
    expect(stale).toBe(true);
    expect(history.undo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    release();
    expect((await result).message).toContain("confirmed in an earlier Draft");
    expect(history.undo).toHaveLength(0);
    expect(c.view.unknown).toBe(false);
  } finally { release(); c.destroy(); history.destroy(); actor.destroy(); f.doc.destroy(); }
});

test("room loss during awaited immutable digest cannot apply or register a confirmed creation", async () => {
  const f = fixture();
  const { ActorDraftUndo } = await import("@ossie/shared");
  const { DraftSessionHistory } = await import("./draft-session-history");
  const { createDraftCreationActions } = await import("./draft-creation-actions");
  const actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => { });
  let allowed = true;
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    const value = await f.created(path.split("/").at(-1)!);
    queueMicrotask(() => { allowed = false; });
    return value;
  }) as typeof api;
  const c = controller(f, request, () => allowed);
  const idle = { view: { pending: false, unknown: false, conflict: false, error: "" } };
  const room = {
    denied: false, stale: false, undo: actor, history, gifs: c, dividers: idle,
    headers: idle, texts: idle, steps: idle, callouts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => allowed ? room : null) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = await createDraftCreationActions(getRoom).createGif(input, f.placement).catch(reason => reason);
    expect(result).toBeInstanceOf(Error);
    expect(history.undo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  } finally { c.destroy(); history.destroy(); actor.destroy(); f.doc.destroy(); }
});

test("a known newer Draft visibly locks the old editor even when fresh authority fails", async () => {
  const { invalidateDraftGeneration } = await import("./draft-generation-boundary");
  const f = fixture();
  let disconnected = false;
  const room = { stale: false, provider: { disconnect: () => { disconnected = true; } } };
  let view = {
    stale: false, connected: true, synced: true,
    presence: [{ id: "peer", name: "Editor", field: null as string | null }], error: ""
  };
  const request = (async (path: string) => path.endsWith(f.content.id) ? f.current() : f.created(path.split("/").at(-1)!, 2)) as typeof api;
  const c = controller(f, request, () => true, async () => { throw new ApiError("Offline"); },
    () => invalidateDraftGeneration(room, change => { view = change(view); }));
  try {
    await expect(c.create(input, f.placement)).rejects.toThrow("confirmed in an earlier Draft");
    expect(room.stale).toBe(true);
    expect(disconnected).toBe(true);
    expect(view).toMatchObject({ stale: true, connected: false, synced: false, presence: [] });
    expect(view.error).toContain("Reopen");
    expect(c.view.unknown).toBe(false);
    expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("definitive session denial clears the unresolved GIF attempt before any authority retry", async () => {
  const f = fixture(); let denials = 0;
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  const c = new DraftGifController(f.content.id, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { throw new Error("Must not delay denial"); }, () => true, async () => { }, request, () => { denials++; });
  try {
    await expect(c.create(input, f.placement)).rejects.toThrow("Session unavailable");
    expect(denials).toBeGreaterThan(0);
    expect(c.view.pending).toBe(false);
    expect(c.view.unknown).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("a known newer generation locks the editor before receipt hashing finishes", async () => {
  const { spyOn } = await import("bun:test");
  const f = fixture();
  let id = "", stale = false, hashing = false, release = (_bytes: ArrayBuffer) => { };
  const response = await f.created("unused", 2);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentGif(f.gifId, input)));
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    id = path.split("/").at(-1)!;
    return { ...response, operation: { ...response.operation!, operationId: id } };
  }) as typeof api;
  const c = controller(f, request, () => true, async () => { }, () => { stale = true; });
  const digest = spyOn(crypto.subtle, "digest").mockImplementation(() => {
    hashing = true;
    return new Promise<ArrayBuffer>(resolve => { release = resolve; });
  });
  const pending = c.create(input, f.placement).catch(reason => reason);
  try {
    await until(() => hashing);
    expect(stale).toBe(true);
    expect(c.view.pending).toBe(true);
    release(hash);
    expect((await pending).message).toContain("confirmed in an earlier Draft");
  } finally { digest.mockRestore(); release(hash); c.destroy(); await pending; f.doc.destroy(); }
});

test("GIF immutable receipts reject extra or missing fields and extra placement fields", async () => {
  for (const invalid of ["extra", "missing", "placement"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.created(path.split("/").at(-1)!, 1, 3);
      const op = value.operation as unknown as Record<string, unknown>;
      if (invalid === "extra") op.unexpected = true;
      if (invalid === "missing") delete op.sourceOperationId;
      if (invalid === "placement") (op.placement as Record<string, unknown>).unexpected = true;
      return value;
    }) as typeof api;
    const c = controller(f, request);
    const pending = c.create(input, f.placement).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("ordinary GIF deletion preserves the reviewed revision and resolves a lost response with one exact GET", async () => {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, input, f.placement, {});
  let posts = 0, checks = 0, operationId = "";
  const request = (async (path: string, body?: DocumentGifProposal) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 3 } };
    if (body) {
      posts++; operationId = path.split("/").at(-1)!;
      expect(body).toEqual({ generation: 1, action: "delete", gifId: f.gifId, gif: null, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
      throw new ApiError("Lost response");
    }
    checks++;
    expect(path).toBe(`/api/contents/${f.content.id}/gif-operations/${operationId}?generation=1`);
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
      removeDocumentGif(copy, f.gifId, f.placement, {});
      return { content: { ...f.content, revision: 4 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId, action: "delete", gifId: f.gifId, placement: f.placement, gifDigest: await gifDigest(f.gifId), sourceOperationId: null, generation: 1, revision: 4 } };
    } finally { copy.destroy(); }
  }) as typeof api;
  const c = controller(f, request);
  try {
    const reviewedInput = { ...input };
    const pending = c.delete(f.gifId, f.placement, 3, reviewedInput).catch(reason => reason);
    reviewedInput.altText = "Caller changed the input after submission";
    await until(() => c.view.unknown);
    c.dismissError();
    expect(c.view.unknown).toBe(true);
    await c.check();
    expect(c.view.unknown).toBe(false);
    expect((await pending).action).toBe("delete");
    expect(posts).toBe(1); expect(checks).toBe(1);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks", []);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("ordinary deletion inverses restore on Undo and remove on Redo without changing the original source", async () => {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, input, f.placement, {});
  const entry = { operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "delete" as const,
    gifId: f.gifId, placement: f.placement, generation: 1, revision: 3, gifDigest: await gifDigest(f.gifId) };
  for (const direction of ["undo", "redo"] as const) {
    let captured: DocumentGifProposal | undefined;
    const request = (async (path: string, body?: DocumentGifProposal) => {
      if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 3 } };
      captured = body;
      throw new ApiError("Concurrent change", 409);
    }) as typeof api;
    const c = controller(f, request);
    try {
      await expect(c.inverse(entry, direction, entry.operationId)).rejects.toThrow("Concurrent change");
      expect(captured).toMatchObject({ action: direction === "undo" ? "restore" : "remove", sourceOperationId: entry.sourceOperationId,
        expectedOperationId: entry.operationId, expectedRevision: null });
    } finally { c.destroy(); }
  }
  f.doc.destroy();
});

test("ordinary deletion refuses wrong source, gap, revision and visible lifecycle receipts before applying state", async () => {
  for (const malformed of ["source", "gap", "revision", "lifecycle"] as const) {
    const f = fixture();
    createDocumentGif(f.doc, f.gifId, input, f.placement, {});
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 2 } };
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, before);
        if (malformed !== "lifecycle") removeDocumentGif(copy, f.gifId, f.placement, {});
        return { content: { ...f.content, revision: 3 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
          operation: { operationId: path.split("/").at(-1)!, action: "delete", gifId: f.gifId,
            placement: malformed === "gap" ? { ...f.placement, nextBlockId: createId() } : f.placement,
            gifDigest: await gifDigest(f.gifId), sourceOperationId: malformed === "source" ? crypto.randomUUID() : null,
            generation: 1, revision: malformed === "revision" ? 4 : 3 } };
      } finally { copy.destroy(); }
    }) as typeof api;
    const c = controller(f, request), pending = c.delete(f.gifId, f.placement, 2, input).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});


test("stale ordinary deletion never rebases its reviewed revision to the fresh read", async () => {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, input, f.placement, {});
  const before = Y.encodeStateAsUpdate(f.doc);
  let posts = 0;
  const request = (async (path: string, body?: DocumentGifProposal) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 4 } };
    posts++;
    expect(body!.expectedRevision).toBe(3);
    throw new ApiError("The reviewed Draft changed", 409);
  }) as typeof api;
  const c = controller(f, request);
  try {
    await expect(c.delete(f.gifId, f.placement, 3, input)).rejects.toThrow("reviewed Draft changed");
    expect(posts).toBe(1);
    expect(c.view.conflict).toBe(true);
    expect(c.view.unknown).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("GIF deletion review flushes first and returns the authoritative exact gap and revision", async () => {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, input, f.placement, {});
  let flushed = false, reads = 0;
  const request = (async (path: string) => {
    expect(flushed).toBe(true);
    expect(path).toBe(`/api/contents/${f.content.id}`);
    reads++;
    return { content: { ...f.content, revision: 7 }, draft: decodeDraft(Y.encodeStateAsUpdate(f.doc)) };
  }) as typeof api;
  const c = new DraftGifController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true,
    async () => { flushed = true; }, request);
  try {
    const review = await c.reviewDeletion(f.gifId);
    expect(review.revision).toBe(7);
    expect(review.placement).toEqual(f.placement);
    expect(review.draft.sections[0]!.blocks[0]).toEqual({ id: f.gifId, type: "gif", ...input });
    expect(reads).toBe(1);
    expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("GIF deletion review refuses an older room and a missing target without exposing a proposal", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let checked = 0, stale = false;
    const request = (async () => ({ ...f.current(), content: { ...f.content, generation } })) as typeof api;
    const c = controller(f, request, () => true, async () => { checked++; }, () => { stale = true; });
    try {
      await expect(c.reviewDeletion(f.gifId)).rejects.toThrow(generation === 2 ? "current generation" : "no longer available");
      expect(stale).toBe(generation === 2);
      expect(checked).toBe(generation === 2 ? 1 : 0);
      expect(c.view.pending).toBe(false);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

async function duplicateGifFixture() {
  const f = fixture();
  createDocumentGif(f.doc, f.gifId, { ...input, altText: " Padded alt ", decorative: true }, f.placement, {});
  const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
  if (draft.kind !== "document") throw new Error();
  const rawSource = draft.sections[0]!.blocks[0]!;
  if (rawSource.type !== "gif") throw new Error();
  const source = rawSource;
  const placement: DocumentBlockPlacement = { ...f.placement, previousBlockId: source.id };
  const copiedId = createId();
  async function response(uuid: string) {
    const saved = new Y.Doc();
    try {
      Y.applyUpdate(saved, Y.encodeStateAsUpdate(f.doc));
      duplicateDocumentBlock(saved, copiedId, source.id, [], placement, {});
      const copy = { ...structuredClone(source), id: copiedId };
      const hash = async (value: unknown) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value))))].map(byte => byte.toString(16).padStart(2, "0")).join("");
      return { content: { ...f.content, revision: 2 }, draft: decodeDraft(Y.encodeStateAsUpdate(saved)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(saved)).toString("base64"),
        operation: { operationId: uuid, action: "duplicate" as const, gifId: copiedId, placement, gifDigest: await hash(copy), sourceOperationId: null, generation: 1, revision: 2,
          duplicateSource: { blockId: source.id, blockDigest: await hash(source), annotationIds: [] as string[] } } };
    } finally { saved.destroy(); }
  }
  return { ...f, source, placement, copiedId, draft, response };
}

test("gif duplication freezes literal source and recovers exact UUID using GET only", async () => {
  const f = await duplicateGifFixture();
  let uuid = "", posts = 0, checks = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return { content: f.content, draft: f.draft };
    if (body) { posts++; uuid = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
    checks++; return f.response(uuid);
  }) as typeof api;
  const c = controller(f, request);
  try {
    const source = structuredClone(f.source);
    const pending = c.duplicate(source, f.placement, 1);
    source.altText = "caller mutation";
    await until(() => c.view.unknown);
    await c.check();
    const outcome = await pending;
    expect(outcome.gifId).toBe(f.copiedId);
    expect(outcome.gifId).not.toBe(f.source.id);
    expect(posts).toBe(1); expect(checks).toBe(1);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks.1.altText", " Padded alt ");
  } finally { c.destroy(); f.doc.destroy(); }
});

test("gif duplication rejects forged provenance/copy and stale authoritative source without merging", async () => {
  for (const malformed of ["extra", "source", "sourceDigest", "identity", "invalidId", "annotations", "copyDigest", "nativeCopy", "nativeSource", "changedSource", "stale", "changedGap"] as const) {
    const f = await duplicateGifFixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    let posts = 0;
    const request = (async (path: string, body?: unknown) => {
      if (path.endsWith(f.content.id)) {
        const draft = structuredClone(f.draft);
        if (malformed === "changedSource") Object.assign(draft.sections[0]!.blocks[0]!, { altText: "peer change" });
        if (malformed === "changedGap") draft.sections[0]!.blocks.push({ id: createId(), type: "divider" });
        return { content: { ...f.content, revision: malformed === "stale" ? 2 : 1 }, draft };
      }
      posts++;
      const value = await f.response(path.split("/").at(-1)!);
      if (malformed === "extra") Object.assign(value.operation.duplicateSource, { private: true });
      if (malformed === "source") value.operation.duplicateSource.blockId = createId();
      if (malformed === "sourceDigest") value.operation.duplicateSource.blockDigest = "0".repeat(64);
      if (malformed === "identity") value.operation.gifId = f.source.id;
      if (malformed === "invalidId") value.operation.gifId = "invalid";
      if (malformed === "annotations") value.operation.duplicateSource.annotationIds.push(createId());
      if (malformed === "copyDigest") value.operation.gifDigest = "0".repeat(64);
      if (malformed === "nativeCopy" || malformed === "nativeSource") {
        const native = new Y.Doc();
        try { Y.applyUpdate(native, Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0)));
          const block = (native.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(malformed === "nativeSource" ? f.source.id : f.copiedId)!;
          block.set("altText", "forged");
          value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(native)).toString("base64");
        } finally { native.destroy(); }
      }
      return value;
    }) as typeof api;
    const c = controller(f, request);
    try {
      const pending = c.duplicate(f.source, f.placement, 1).catch(reason => reason);
      if (malformed === "stale" || malformed === "changedSource" || malformed === "changedGap") { expect(await pending).toBeInstanceOf(Error); expect(posts).toBe(0); }
      else { await until(() => c.view.unknown); c.destroy(); expect(await pending).toBeInstanceOf(Error); expect(posts).toBe(1); }
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});


test("gif duplicate old-generation receipt confirms only historical outcome without merging", async () => {
  const f = await duplicateGifFixture();
  const before = Y.encodeStateAsUpdate(f.doc);
  let uuid = "", posts = 0, checks = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return { content: f.content, draft: f.draft };
    if (body) { posts++; uuid = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    checks++;
    const value = await f.response(uuid); value.content.generation = 2; return value;
  }) as typeof api;
  const c = controller(f, request);
  try {
    const pending = c.duplicate(f.source, f.placement, 1).catch(reason => reason);
    await until(() => c.view.unknown); await c.check();
    expect((await pending).message).toContain("confirmed in an earlier Draft");
    expect(posts).toBe(1); expect(checks).toBe(1);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { c.destroy(); f.doc.destroy(); }
});
