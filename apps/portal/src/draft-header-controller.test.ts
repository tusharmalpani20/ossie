import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildBlankDraft, createId, createDocumentHeader, removeDocumentHeader,
  canonicalInitialDocumentHeader, decodeDraft,
  duplicateDocumentBlock, type DocumentHeader,
  type DocumentHeaderProposal, type DocumentHeaderStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftHeaderController } from "./draft-header-controller";

async function headerDigest(id: string, title: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentHeader(id, title)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  const content = { id: createId(), projectId: createId(), kind: "document" as const, title: "Guide", generation: 1, revision: 1 };
  const headerId = createId();
  const current = () => ({ content, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function created(id: string, generation = 1, revision = 2): Promise<DocumentHeaderStatus> {
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      createDocumentHeader(copy, headerId, "Open settings", placement, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(copy));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { ...content, generation, revision }, draft,
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId: id, action: "create", headerId, placement, headerDigest: await headerDigest(headerId, "Open settings"), sourceOperationId: null, generation: 1, revision: 2 }
      };
    } finally { copy.destroy(); }
  }
  return { doc, placement, content, headerId, current, created };
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(predicate()).toBe(true);
}
function controller(f: Pick<ReturnType<typeof fixture>, "doc" | "content">, request: typeof api, allowed = () => true, authority = async () => { }, olderGeneration = () => { }) {
  return new DraftHeaderController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => { }, authority, allowed, async () => { }, request, () => { }, allowed, olderGeneration);
}

test("lost Header insertion response checks the exact UUID without another POST, including a newer generation", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let id = "", posts = 0, checks = 0;
    const paths: string[] = [];
    const request = (async (path: string, body?: DocumentHeaderProposal) => {
      paths.push(path);
      if (path.endsWith(f.content.id)) return f.current();
      if (body) { posts++; id = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
      checks++;
      return f.created(id, generation);
    }) as typeof api;
    const c = controller(f, request);
    const before = Y.encodeStateAsUpdate(f.doc);
    try {
      const pending = c.create(" Open settings ", f.placement).catch(reason => reason);
      await until(() => c.view.unknown);
      await c.check();
      const outcome = await pending;
      if (generation === 2) expect(outcome.message).toContain("confirmed in an earlier Draft");
      else expect(outcome.headerId).toBe(f.headerId);
      expect(posts).toBe(1); expect(checks).toBe(1);
      expect(paths.at(-1)).toBe(`/api/contents/${f.content.id}/header-operations/${id}?generation=1`);
      if (generation === 2) expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      else expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks.0.title", "Open settings");
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

async function literalDigest(value: unknown) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function duplicateFixture() {
  const f = fixture();
  retainReviewedHeader(f);
  const source: DocumentHeader = { id: f.headerId, type: "header", title: retainedTitle };
  const placement = { ...f.placement, previousBlockId: source.id };
  const copyId = createId();
  const current = () => ({ content: { ...f.content, revision: 3 }, draft: decodeDraft(Y.encodeStateAsUpdate(f.doc)) });
  async function duplicated(operationId: string, generation = 1): Promise<DocumentHeaderStatus> {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc));
      duplicateDocumentBlock(doc, copyId, source.id, [], placement, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind !== "document") throw new Error();
      return { content: { ...f.content, generation, revision: 4 }, draft,
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
        operation: { operationId, action: "duplicate", headerId: copyId, placement,
          headerDigest: await literalDigest({ id: copyId, type: "header", title: retainedTitle }),
          sourceOperationId: null, generation: 1, revision: 4,
          duplicateSource: { blockId: source.id, blockDigest: await literalDigest(source), annotationIds: [] } } };
    } finally { doc.destroy(); }
  }
  return { ...f, source, placement, copyId, current, duplicated };
}

test("Header duplication freezes exact padded source and destination before flush and derives a fresh copy", async () => {
  const f = duplicateFixture();
  const source = structuredClone(f.source), placement = structuredClone(f.placement);
  let body: DocumentHeaderProposal | undefined, release = () => {};
  const request = (async (path: string, proposal?: DocumentHeaderProposal) => {
    if (path.endsWith(f.content.id)) return f.current();
    body = proposal;
    return f.duplicated(path.split("/").at(-1)!);
  }) as typeof api;
  const c = new DraftHeaderController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true,
    () => new Promise<void>(resolve => { release = resolve; }), request);
  try {
    const result = c.duplicate(source, placement, 3);
    source.title = "Caller changed the reviewed title"; placement.sectionId = createId();
    release();
    expect((await result).headerId).toBe(f.copyId);
    expect(body).toEqual({ generation: 1, action: "duplicate", headerId: f.source.id, title: null,
      placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    expect(draft).toHaveProperty("sections.0.blocks", [f.source, { id: f.copyId, type: "header", title: retainedTitle }]);
    const blocks = f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    expect(blocks.get(f.source.id)).not.toBe(blocks.get(f.copyId));
    expect(blocks.get(f.source.id)!.get("title")).not.toBe(blocks.get(f.copyId)!.get("title"));
  } finally { release(); c.destroy(); f.doc.destroy(); }
});

test("Header duplication refuses stale revision, source, or destination before posting", async () => {
  for (const stale of ["revision", "source", "gap", "section"] as const) {
    const f = duplicateFixture(); let posts = 0;
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (_path: string, body?: unknown) => {
      if (body) { posts++; throw new Error("Must not post stale review"); }
      const current = f.current();
      if (stale === "revision") current.content.revision++;
      if (stale === "source" && current.draft.kind === "document") (current.draft.sections[0]!.blocks[0] as DocumentHeader).title = "Peer changed source";
      return current;
    }) as typeof api;
    const c = controller(f, request);
    const destination = stale === "gap" ? { ...f.placement, previousBlockId: null }
      : stale === "section" ? { ...f.placement, sectionId: createId() } : f.placement;
    try {
      await expect(c.duplicate(f.source, destination, 3)).rejects.toThrow("Review");
      expect(posts).toBe(0); expect(c.view.pending).toBe(false);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("Header duplicate provenance and same-revision native source, copy and gap are verified before merge", async () => {
  for (const malformed of ["extra", "missing", "metadataExtra", "metadataMissing", "sourceId", "sourceDigest", "annotations", "sameId", "badId", "trimmedDigest", "nativeCopy", "nativeSource", "nativeGap"] as const) {
    const f = duplicateFixture(), before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.duplicated(path.split("/").at(-1)!);
      const operation = value.operation!;
      if (malformed === "extra") Object.assign(operation, { extra: true });
      if (malformed === "missing") delete operation.duplicateSource;
      if (malformed === "metadataExtra") Object.assign(operation.duplicateSource!, { extra: true });
      if (malformed === "metadataMissing") delete (operation.duplicateSource! as Partial<NonNullable<typeof operation.duplicateSource>>).annotationIds;
      if (malformed === "sourceId") operation.duplicateSource!.blockId = createId();
      if (malformed === "sourceDigest") operation.duplicateSource!.blockDigest = "0".repeat(64);
      if (malformed === "annotations") operation.duplicateSource!.annotationIds = [createId()];
      if (malformed === "sameId") operation.headerId = f.source.id;
      if (malformed === "badId") operation.headerId = f.copyId.toLowerCase();
      if (malformed === "trimmedDigest") operation.headerDigest = await headerDigest(f.copyId, retainedTitle);
      if (malformed.startsWith("native")) {
        const copy = new Y.Doc();
        try {
          Y.applyUpdate(copy, Uint8Array.from(Buffer.from(value.stateBase64, "base64")));
          const blocks = copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
          if (malformed === "nativeCopy" || malformed === "nativeSource") {
            const title = blocks.get(malformed === "nativeCopy" ? f.copyId : f.source.id)!.get("title") as Y.Text;
            title.delete(0, title.length); title.insert(0, malformed === "nativeCopy" ? retainedTitle.trim() : "Peer changed source");
          } else {
            const sections = copy.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>;
            const order = sections.get(f.placement.sectionId)!.get("blockOrder") as Y.Array<string>;
            order.delete(0, order.length); order.insert(0, [f.copyId, f.source.id]);
          }
          value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64");
        } finally { copy.destroy(); }
      }
      return value;
    }) as typeof api;
    const c = controller(f, request), pending = c.duplicate(f.source, f.placement, 3).catch(reason => reason);
    try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("Header duplicate unknown outcome uses one exact GET and cannot merge an earlier-generation copy", async () => {
  for (const generation of [1, 2]) {
    const f = duplicateFixture(), before = Y.encodeStateAsUpdate(f.doc); let id = "", posts = 0, checks = 0;
    const request = (async (path: string, body?: unknown) => {
      if (path.endsWith(f.content.id)) return f.current();
      if (body) { posts++; id = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
      expect(path).toBe(`/api/contents/${f.content.id}/header-operations/${id}?generation=1`);
      checks++; return f.duplicated(id, generation);
    }) as typeof api;
    const c = controller(f, request), pending = c.duplicate(f.source, f.placement, 3).catch(reason => reason);
    try {
      await until(() => c.view.unknown); c.dismissError(); expect(c.view.unknown).toBe(true);
      await expect(c.duplicate(f.source, f.placement, 3)).rejects.toThrow("Resolve");
      await c.check(); const result = await pending;
      expect(posts).toBe(1); expect(checks).toBe(1); expect(c.view.unknown).toBe(false);
      if (generation === 2) { expect(result.message).toContain("confirmed in an earlier Draft"); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
      else expect(result.headerId).toBe(f.copyId);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("authoritative absent Header operation stops for fresh review without replay", async () => {
  const f = fixture(); let posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; throw new ApiError("Lost response"); }
    return f.current();
  }) as typeof api;
  const c = controller(f, request);
  try {
    const pending = c.create("Open settings", f.placement).catch(reason => reason);
    await until(() => c.view.unknown); await c.check();
    expect(await pending).toBeInstanceOf(Error);
    expect(posts).toBe(1); expect(c.view.unknown).toBe(false); expect(c.view.conflict).toBe(true);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Header receipt immutable digest, exact gap and null source bind newer and earlier-generation results", async () => {
  for (const generation of [1, 2]) for (const malformed of ["digest", "gap", "source", "revision"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.created(path.split("/").at(-1)!, generation, 3);
      if (malformed === "digest") value.operation!.headerDigest = "0".repeat(64);
      if (malformed === "gap") value.operation!.placement = { ...f.placement, previousBlockId: createId() };
      if (malformed === "source") value.operation!.sourceOperationId = crypto.randomUUID();
      if (malformed === "revision") value.operation!.revision = 3;
      return value;
    }) as typeof api;
    const c = controller(f, request);
    const pending = c.create("Open settings", f.placement).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("same-revision Header inverse validates the retained full initial payload", async () => {
  const f = fixture();
  createDocumentHeader(f.doc, f.headerId, "Open settings", f.placement, {});
  const initialDigest = await headerDigest(f.headerId, "Open settings");
  const entry = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "create" as const,
    headerId: f.headerId, placement: f.placement, generation: 1, revision: 2, headerDigest: initialDigest
  };
  const before = Y.encodeStateAsUpdate(f.doc);
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 2 } };
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, before);
      removeDocumentHeader(copy, f.headerId, f.placement, {});
      const block = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.headerId)!;
      const title = block.get("title") as Y.Text;
      title.delete(0, title.length); title.insert(0, "Unexpected retained title");
      const draft = decodeDraft(Y.encodeStateAsUpdate(copy));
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
    denied: false, stale: false, undo: actor, history, headers: c,
    gifs: idle, dividers: idle, texts: idle, steps: idle, callouts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => room) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = createDraftCreationActions(getRoom).createHeader("Open settings", f.placement).catch(reason => reason);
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
    denied: false, stale: false, undo: actor, history, headers: c,
    gifs: idle, dividers: idle, texts: idle, steps: idle, callouts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => allowed ? room : null) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = await createDraftCreationActions(getRoom).createHeader("Open settings", f.placement).catch(reason => reason);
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
    await expect(c.create("Open settings", f.placement)).rejects.toThrow("confirmed in an earlier Draft");
    expect(room.stale).toBe(true);
    expect(disconnected).toBe(true);
    expect(view).toMatchObject({ stale: true, connected: false, synced: false, presence: [] });
    expect(view.error).toContain("Reopen");
    expect(c.view.unknown).toBe(false);
    expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("definitive session denial clears the unresolved Header attempt before any authority retry", async () => {
  const f = fixture(); let denials = 0;
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  const c = new DraftHeaderController(f.content.id, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { throw new Error("Must not delay denial"); }, () => true, async () => { }, request, () => { denials++; });
  try {
    await expect(c.create("Open settings", f.placement)).rejects.toThrow("Session unavailable");
    expect(denials).toBeGreaterThan(0);
    expect(c.view.pending).toBe(false);
    expect(c.view.unknown).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});


// Native edits retain whitespace; deletion must not reuse creation trimming.
const retainedTitle = "  References after a peer edit  ";
function retainReviewedHeader(f: ReturnType<typeof fixture>) {
  createDocumentHeader(f.doc, f.headerId, retainedTitle, f.placement, {});
  const title = ((f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.headerId)!.get("title")) as Y.Text;
  title.delete(0, title.length); title.insert(0, retainedTitle);
}
async function retainedHeaderDigest(id: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ id, type: "header", title: retainedTitle })));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

test("ordinary Header deletion preserves the reviewed revision and resolves a lost response with one exact GET", async () => {
  const f = fixture();
  retainReviewedHeader(f);
  let posts = 0, checks = 0, operationId = "";
  const request = (async (path: string, body?: DocumentHeaderProposal) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 3 } };
    if (body) {
      posts++; operationId = path.split("/").at(-1)!;
      expect(body).toEqual({ generation: 1, action: "delete", headerId: f.headerId, title: null, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
      throw new ApiError("Lost response");
    }
    checks++;
    expect(path).toBe(`/api/contents/${f.content.id}/header-operations/${operationId}?generation=1`);
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
      removeDocumentHeader(copy, f.headerId, f.placement, {});
      return { content: { ...f.content, revision: 4 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId, action: "delete", headerId: f.headerId, placement: f.placement, headerDigest: await retainedHeaderDigest(f.headerId), sourceOperationId: null, generation: 1, revision: 4 } };
    } finally { copy.destroy(); }
  }) as typeof api;
  const c = controller(f, request);
  try {
    const reviewedTitle = retainedTitle;
    const pending = c.delete(f.headerId, f.placement, 3, reviewedTitle).catch(reason => reason);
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
  retainReviewedHeader(f);
  const entry = { operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "delete" as const,
    headerId: f.headerId, placement: f.placement, generation: 1, revision: 3, headerDigest: await retainedHeaderDigest(f.headerId) };
  for (const direction of ["undo", "redo"] as const) {
    let captured: DocumentHeaderProposal | undefined;
    const request = (async (path: string, body?: DocumentHeaderProposal) => {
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
  for (const malformed of ["source", "gap", "revision", "lifecycle", "title", "extra"] as const) {
    const f = fixture();
    retainReviewedHeader(f);
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 2 } };
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, before);
        if (malformed !== "lifecycle") removeDocumentHeader(copy, f.headerId, f.placement, {});
        if (malformed === "title") {
          const text = ((copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.headerId)!.get("title")) as Y.Text;
          text.delete(0, text.length); text.insert(0, "Peer changed retained title");
        }
        const result = { content: { ...f.content, revision: 3 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
          operation: { operationId: path.split("/").at(-1)!, action: "delete", headerId: f.headerId,
            placement: malformed === "gap" ? { ...f.placement, nextBlockId: createId() } : f.placement,
            headerDigest: await retainedHeaderDigest(f.headerId), sourceOperationId: malformed === "source" ? crypto.randomUUID() : null,
            generation: 1, revision: malformed === "revision" ? 4 : 3 } };
        if (malformed === "extra") Object.assign(result.operation, { unexpected: true });
        return result;
      } finally { copy.destroy(); }
    }) as typeof api;
    const c = controller(f, request), pending = c.delete(f.headerId, f.placement, 2, retainedTitle).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});


test("stale ordinary deletion never rebases its reviewed revision to the fresh read", async () => {
  const f = fixture();
  retainReviewedHeader(f);
  const before = Y.encodeStateAsUpdate(f.doc);
  let posts = 0;
  const request = (async (path: string, body?: DocumentHeaderProposal) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 4 } };
    posts++;
    expect(body!.expectedRevision).toBe(3);
    throw new ApiError("The reviewed Draft changed", 409);
  }) as typeof api;
  const c = controller(f, request);
  try {
    await expect(c.delete(f.headerId, f.placement, 3, retainedTitle)).rejects.toThrow("reviewed Draft changed");
    expect(posts).toBe(1);
    expect(c.view.conflict).toBe(true);
    expect(c.view.unknown).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Header deletion review flushes first and returns the authoritative exact gap and revision", async () => {
  const f = fixture();
  retainReviewedHeader(f);
  let flushed = false, reads = 0;
  const request = (async (path: string) => {
    expect(flushed).toBe(true);
    expect(path).toBe(`/api/contents/${f.content.id}`);
    reads++;
    return { content: { ...f.content, revision: 7 }, draft: decodeDraft(Y.encodeStateAsUpdate(f.doc)) };
  }) as typeof api;
  const c = new DraftHeaderController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true,
    async () => { flushed = true; }, request);
  try {
    const review = await c.reviewDeletion(f.headerId);
    expect(review.revision).toBe(7);
    expect(review.placement).toEqual(f.placement);
    expect(review.draft.sections[0]!.blocks[0]).toEqual({ id: f.headerId, type: "header", title: retainedTitle });
    expect(reads).toBe(1);
    expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Header deletion review refuses an older room and a missing target without exposing a proposal", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let checked = 0, stale = false;
    const request = (async () => ({ ...f.current(), content: { ...f.content, generation } })) as typeof api;
    const c = controller(f, request, () => true, async () => { checked++; }, () => { stale = true; });
    try {
      await expect(c.reviewDeletion(f.headerId)).rejects.toThrow(generation === 2 ? "current generation" : "no longer available");
      expect(stale).toBe(generation === 2);
      expect(checked).toBe(generation === 2 ? 1 : 0);
      expect(c.view.pending).toBe(false);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("a known newer generation locks the editor before receipt hashing finishes", async () => {
  const { spyOn } = await import("bun:test");
  const f = fixture();
  let id = "", stale = false, hashing = false, release = (_bytes: ArrayBuffer) => { };
  const response = await f.created("unused", 2);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentHeader(f.headerId, "Open settings")));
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
  const pending = c.create("Open settings", f.placement).catch(reason => reason);
  try {
    await until(() => hashing);
    expect(stale).toBe(true);
    expect(c.view.pending).toBe(true);
    release(hash);
    expect((await pending).message).toContain("confirmed in an earlier Draft");
  } finally { digest.mockRestore(); release(hash); c.destroy(); await pending; f.doc.destroy(); }
});
