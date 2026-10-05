import type { ContentReceipt } from "./content-types";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  duplicateDocumentBlock, copiedDocumentBlock, type DocumentCallout, type DocumentBlockPlacement,
  buildBlankDraft, createId, createDocumentCallout, removeDocumentCallout,
  canonicalInitialDocumentCallout, decodeDraft,
  type DocumentCalloutProposal, type DocumentCalloutStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftCalloutController } from "./draft-callout-controller";

async function blockDigest(id: string, type: "tip" | "alert") {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentCallout(id, type)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  const content = { id: createId(), projectId: createId(), kind: "document" as const, title: "Guide", generation: 1, revision: 1 };
  const blockId = createId();
  const current = () => ({ content, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function created(id: string, generation = 1, revision = 2): Promise<DocumentCalloutStatus> {
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      createDocumentCallout(copy, blockId, "tip", placement, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(copy));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { ...content, generation, revision }, draft,
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId: id, action: "create", blockId, placement, calloutType: "tip", blockDigest: await blockDigest(blockId, "tip"), sourceOperationId: null, generation: 1, revision: 2 }
      };
    } finally { copy.destroy(); }
  }
  return { doc, placement, content, blockId, current, created };
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(predicate()).toBe(true);
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, allowed = () => true, authority = async () => { }, olderGeneration = () => { }) {
  return new DraftCalloutController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => { }, authority, allowed, async () => { }, request, () => { }, allowed, olderGeneration);
}

test("lost Callout insertion response checks the exact UUID without another POST, including a newer generation", async () => {
  for (const generation of [1, 2]) {
    const f = fixture();
    let id = "", posts = 0, checks = 0;
    const paths: string[] = [];
    const request = (async (path: string, body?: DocumentCalloutProposal) => {
      paths.push(path);
      if (path.endsWith(f.content.id)) return f.current();
      if (body) { posts++; id = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
      checks++;
      return f.created(id, generation);
    }) as typeof api;
    const c = controller(f, request);
    const before = Y.encodeStateAsUpdate(f.doc);
    try {
      const pending = c.create("tip", f.placement).catch(reason => reason);
      await until(() => c.view.unknown);
      await c.check();
      const outcome = await pending;
      if (generation === 2) expect(outcome.message).toContain("confirmed in an earlier Draft");
      else expect(outcome.blockId).toBe(f.blockId);
      expect(posts).toBe(1); expect(checks).toBe(1);
      expect(paths.at(-1)).toBe(`/api/contents/${f.content.id}/callout-operations/${id}?generation=1`);
      if (generation === 2) expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      else expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks.0.type", "tip");
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("authoritative absent Callout operation stops for fresh review without replay", async () => {
  const f = fixture(); let posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; throw new ApiError("Lost response"); }
    return f.current();
  }) as typeof api;
  const c = controller(f, request);
  try {
    const pending = c.create("tip", f.placement).catch(reason => reason);
    await until(() => c.view.unknown); await c.check();
    expect(await pending).toBeInstanceOf(Error);
    expect(posts).toBe(1); expect(c.view.unknown).toBe(false); expect(c.view.conflict).toBe(true);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Callout receipt immutable digest, exact gap and null source bind newer and earlier-generation results", async () => {
  for (const generation of [1, 2]) for (const malformed of ["digest", "gap", "source", "revision", "type"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.created(path.split("/").at(-1)!, generation, 3);
      if (malformed === "digest") value.operation!.blockDigest = "0".repeat(64);
      if (malformed === "gap") value.operation!.placement = { ...f.placement, previousBlockId: createId() };
      if (malformed === "source") value.operation!.sourceOperationId = crypto.randomUUID();
      if (malformed === "type") value.operation!.calloutType = "alert";
      if (malformed === "revision") value.operation!.revision = 3;
      return value;
    }) as typeof api;
    const c = controller(f, request);
    const pending = c.create("tip", f.placement).catch(reason => reason);
    try {
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("same-revision Callout inverse validates the retained full initial payload", async () => {
  const f = fixture();
  createDocumentCallout(f.doc, f.blockId, "tip", f.placement, {});
  const initialDigest = await blockDigest(f.blockId, "tip");
  const entry = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "create" as const,
    blockId: f.blockId, calloutType: "tip" as const, placement: f.placement, generation: 1, revision: 2, blockDigest: initialDigest
  };
  const before = Y.encodeStateAsUpdate(f.doc);
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 2 } };
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, before);
      removeDocumentCallout(copy, f.blockId, f.placement, {});
      const block = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.blockId)!;
      const body = block.get("body") as Y.XmlFragment;
      const paragraph = body.get(0) as Y.XmlElement;
      const text = new Y.XmlText(); text.insert(0, "Unexpected retained prose"); paragraph.insert(0, [text]);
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
    denied: false, stale: false, undo: actor, history, steps: idle, callouts: c,
    gifs: idle, headers: idle, dividers: idle, texts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => room) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = createDraftCreationActions(getRoom).createCallout("tip", f.placement).catch(reason => reason);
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
    denied: false, stale: false, undo: actor, history, steps: idle, callouts: c,
    gifs: idle, headers: idle, dividers: idle, texts: idle, sectionCreations: idle, moves: idle, sectionMoves: idle,
    annotations: idle, replacements: idle, removals: idle, attachments: idle, redactions: idle
  };
  const getRoom = (() => allowed ? room : null) as Parameters<typeof createDraftCreationActions>[0];
  const bytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const result = await createDraftCreationActions(getRoom).createCallout("tip", f.placement).catch(reason => reason);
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
    await expect(c.create("tip", f.placement)).rejects.toThrow("confirmed in an earlier Draft");
    expect(room.stale).toBe(true);
    expect(disconnected).toBe(true);
    expect(view).toMatchObject({ stale: true, connected: false, synced: false, presence: [] });
    expect(view.error).toContain("Reopen");
    expect(c.view.unknown).toBe(false);
    expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("definitive session denial clears the unresolved Callout attempt before any authority retry", async () => {
  const f = fixture(); let denials = 0;
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return f.current();
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  const c = new DraftCalloutController(f.content.id, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { throw new Error("Must not delay denial"); }, () => true, async () => { }, request, () => { denials++; });
  try {
    await expect(c.create("tip", f.placement)).rejects.toThrow("Session unavailable");
    expect(denials).toBeGreaterThan(0);
    expect(c.view.pending).toBe(false);
    expect(c.view.unknown).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

function retainedCallout(f: ReturnType<typeof fixture>, type: "tip" | "alert") {
  createDocumentCallout(f.doc, f.blockId, type, f.placement, {});
  if (type === "tip") {
    const block = (f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.blockId)!;
    const paragraph = (block.get("body") as Y.XmlFragment).get(0) as Y.XmlElement;
    const text = new Y.XmlText(); text.insert(0, "Peer-authored source guidance"); paragraph.insert(0, [text]);
  }
  const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
  if (draft.kind !== "document") throw new Error();
  const block = draft.sections[0]!.blocks[0]!;
  if (block.type !== "tip" && block.type !== "alert") throw new Error();
  return block;
}
async function retainedDigest(block: unknown) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(block)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

test("ordinary Tip and empty Alert deletion freeze the reviewed body and recover one lost POST with exact GET", async () => {
  for (const type of ["tip", "alert"] as const) {
    const f = fixture(), reviewed = retainedCallout(f, type), digest = await retainedDigest(reviewed);
    let posts = 0, checks = 0, id = "";
    const request = (async (path: string, body?: DocumentCalloutProposal) => {
      if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 5 } };
      if (body) {
        posts++; id = path.split("/").at(-1)!;
        expect(body).toEqual({ generation: 1, action: "delete", blockId: f.blockId, calloutType: type,
          placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
        throw new ApiError("Lost response");
      }
      checks++; expect(path).toBe(`/api/contents/${f.content.id}/callout-operations/${id}?generation=1`);
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc)); removeDocumentCallout(copy, f.blockId, f.placement, {});
        return { content: { ...f.content, revision: 5 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)),
          stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
          operation: { operationId: id, action: "delete", blockId: f.blockId, calloutType: type, placement: f.placement,
            blockDigest: digest, sourceOperationId: null, generation: 1, revision: 4 } };
      } finally { copy.destroy(); }
    }) as typeof api;
    const c = controller(f, request);
    try {
      const pending = c.delete(f.blockId, type, f.placement, 3, reviewed.body).catch(reason => reason);
      // A later mutation of caller-owned JSON must not change the saved attempt's digest.
      reviewed.body.content.push({ type: "paragraph", content: [] });
      await until(() => c.view.unknown); c.dismissError(); expect(c.view.unknown).toBe(true);
      await c.check(); expect((await pending).action).toBe("delete");
      expect(posts).toBe(1); expect(checks).toBe(1);
      expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toHaveProperty("sections.0.blocks", []);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("callout deletion inverse preserves original delete orientation, kind, source and latest guard", async () => {
  const f = fixture(), reviewed = retainedCallout(f, "tip");
  const entry = { operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(), action: "delete" as const,
    blockId: f.blockId, calloutType: "tip" as const, placement: f.placement, blockDigest: await retainedDigest(reviewed), generation: 1, revision: 3 };
  for (const direction of ["undo", "redo"] as const) {
    let captured: DocumentCalloutProposal | undefined;
    const request = (async (path: string, body?: DocumentCalloutProposal) => {
      if (path.endsWith(f.content.id)) return f.current();
      captured = body; throw new ApiError("Peer changed this body", 409);
    }) as typeof api;
    const c = controller(f, request);
    try {
      await expect(c.inverse(entry, direction, entry.operationId)).rejects.toThrow("Peer changed");
      expect(captured).toMatchObject({ action: direction === "undo" ? "restore" : "remove", calloutType: "tip",
        sourceOperationId: entry.sourceOperationId, expectedOperationId: entry.operationId, expectedRevision: null });
    } finally { c.destroy(); }
  }
  f.doc.destroy();
});

test("callout deletion checks receipt shape, kind, source, gap, revision, retained body and hidden state before merge", async () => {
  for (const malformed of ["extra", "kind", "source", "gap", "revision", "body", "visible"] as const) {
    const f = fixture(), reviewed = retainedCallout(f, "tip"), before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, before);
        if (malformed !== "visible") removeDocumentCallout(copy, f.blockId, f.placement, {});
        if (malformed === "body") {
          const block = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.blockId)!;
          ((block.get("body") as Y.XmlFragment).get(0) as Y.XmlElement).insert(1, [new Y.XmlText("Unexpected retained body")]);
        }
        const operation = { operationId: path.split("/").at(-1)!, action: "delete", blockId: f.blockId,
          calloutType: malformed === "kind" ? "alert" : "tip", sourceOperationId: malformed === "source" ? crypto.randomUUID() : null,
          placement: malformed === "gap" ? { ...f.placement, nextBlockId: createId() } : f.placement,
          blockDigest: await retainedDigest(reviewed), generation: 1, revision: malformed === "revision" ? 3 : 2 };
        if (malformed === "extra") Object.assign(operation, { unexpected: true });
        return { content: { ...f.content, revision: 2 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)),
          stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation };
      } finally { copy.destroy(); }
    }) as typeof api;
    const c = controller(f, request), pending = c.delete(f.blockId, "tip", f.placement, 1, reviewed.body).catch(reason => reason);
    try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("callout review flushes and returns exact current body, kind, position and revision", async () => {
  const f = fixture(), reviewed = retainedCallout(f, "tip"); let flushed = false;
  const request = (async () => {
    expect(flushed).toBe(true);
    return { content: { ...f.content, revision: 7 }, draft: decodeDraft(Y.encodeStateAsUpdate(f.doc)) };
  }) as typeof api;
  const c = new DraftCalloutController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true,
    async () => { flushed = true; }, request);
  try {
    const review = await c.reviewDeletion(f.blockId);
    expect(review.revision).toBe(7); expect(review.placement).toEqual(f.placement);
    expect(review.draft.sections[0]!.blocks[0]).toEqual(reviewed); expect(c.view.pending).toBe(false);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("a known newer generation locks the editor before receipt hashing finishes", async () => {
  const { spyOn } = await import("bun:test");
  const f = fixture();
  let id = "", stale = false, hashing = false, release = (_bytes: ArrayBuffer) => { };
  const response = await f.created("unused", 2);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInitialDocumentCallout(f.blockId, "tip")));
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
  const pending = c.create("tip", f.placement).catch(reason => reason);
  try {
    await until(() => hashing);
    expect(stale).toBe(true);
    expect(c.view.pending).toBe(true);
    release(hash);
    expect((await pending).message).toContain("confirmed in an earlier Draft");
  } finally { digest.mockRestore(); release(hash); c.destroy(); await pending; f.doc.destroy(); }
});

// Duplication uses actual native source/copy state; the transport supplies receipts only.

async function settleDuplicate(controller: DraftCalloutController) {
  const deadline = Date.now() + 1000;
  while (controller.view.pending && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 1));
  expect(controller.view.pending).toBe(false);
}
async function duplicateFixture(kind: "tip" | "alert", mode = "valid") {
  const doc = new Y.Doc(), server = new Y.Doc();
  Y.applyUpdate(server, buildBlankDraft("document", "Guide", "").state);
  const initial = decodeDraft(Y.encodeStateAsUpdate(server)); if (initial.kind !== "document") throw Error();
  const sourceId = createId(), newId = createId(), contentId = createId();
  const empty = { sectionId: initial.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentCallout(server, sourceId, kind, empty, {});
  const sourceMap = (server.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(sourceId)!;
  const body = sourceMap.get("body") as Y.XmlFragment, paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
  text.insert(0, "  Rich 🐙 source  ", { bold: {} }); paragraph.insert(0, [text]);
  body.delete(0, body.length); body.insert(0, [paragraph]);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
  const reviewed = decodeDraft(Y.encodeStateAsUpdate(server)); if (reviewed.kind !== "document") throw Error();
  const source = reviewed.sections[0]!.blocks[0] as DocumentCallout;
  const sourceSnapshot = structuredClone(source);
  const placement: DocumentBlockPlacement = { ...empty, previousBlockId: sourceId };
  const content = { id: contentId, projectId: createId(), kind: "document", generation: 1, revision: 4 } as ContentReceipt["content"];
  const calls: { path: string; body?: unknown }[] = [];
  let receipt: unknown;
  const sha = async (value: unknown) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)))).toString("hex");
  const request = async (path: string, proposal?: DocumentCalloutProposal) => {
    calls.push({ path, body: proposal });
    if (path === `/api/contents/${contentId}`) return { content, draft: decodeDraft(Y.encodeStateAsUpdate(server)) };
    if (!proposal) return receipt;
    expect(proposal).toEqual({ generation: 1, action: "duplicate", blockId: sourceId, calloutType: kind, placement: { ...empty, previousBlockId: sourceId }, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null });
    const result = duplicateDocumentBlock(server, newId, sourceId, [], proposal.placement, {});
    const operation = { operationId: path.split("/").at(-1)!, action: "duplicate", blockId: newId, calloutType: kind, placement: proposal.placement,
      blockDigest: await sha(result.block), sourceOperationId: null, generation: 1, revision: 5,
      duplicateSource: { blockId: sourceId, blockDigest: await sha(sourceSnapshot), annotationIds: [] } };
    if (mode === "metadata") (operation.duplicateSource as unknown as Record<string, unknown>).extra = true;
    if (mode === "sourceDigest") operation.duplicateSource.blockDigest = "0".repeat(64);
    if (mode === "marks") operation.duplicateSource.annotationIds = [createId()] as never;
    if (mode === "copyDigest") operation.blockDigest = "0".repeat(64);
    if (mode === "sourceId") operation.blockId = sourceId;
    if (mode === "nativeSource") text.insert(0, "changed");
    if (mode === "nativeCopy") {
      const copiedBody = (server.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(newId)!.get("body") as Y.XmlFragment;
      (copiedBody.get(0) as Y.XmlElement).insert(0, [new Y.XmlText("changed")]);
    }
    if (mode === "nativeGap") {
      const section = (server.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(empty.sectionId)!;
      const order = section.get("blockOrder") as Y.Array<string>; order.delete(0, 2); order.insert(0, [newId, sourceId]);
    }
    receipt = { content: { ...content, revision: 5 }, operation, draft: decodeDraft(Y.encodeStateAsUpdate(server)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(server)).toString("base64") };
    if (mode === "lost") throw new ApiError("Lost response", 0);
    return receipt;
  };
  const provider = { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider;
  const controller = new DraftCalloutController(contentId, 1, doc, provider, () => {}, async () => {}, () => true, async () => {}, request as typeof api);
  return { doc, server, controller, source, placement, newId, calls, text, close() { controller.destroy(); doc.destroy(); server.destroy(); } };
}

test("duplicate freezes rich full source and destination and recovers a lost response using GET only", async () => {
  for (const kind of ["tip", "alert"] as const) {
    const f = await duplicateFixture(kind, "lost");
    const original = structuredClone(f.source), destination = structuredClone(f.placement);
    const outcome = f.controller.duplicate(f.source, f.placement, 4); outcome.catch(() => {});
    try {
      f.source.body.content = []; f.placement.previousBlockId = null;
      await settleDuplicate(f.controller); expect(f.controller.view).toMatchObject({ unknown: true });
      await f.controller.check(); const operation = await outcome;
      expect(operation.blockId).toBe(f.newId); expect(operation.placement).toEqual(destination);
      const saved = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (saved.kind !== "document") throw Error();
      expect(saved.sections[0]!.blocks[1]).toEqual(copiedDocumentBlock(original, f.newId, []));
      expect(f.calls.filter(call => call.body)).toHaveLength(1);
      expect(f.calls.at(-1)!.path).toContain("?generation=1");
    } finally { f.close(); }
  }
});
test("duplicate rejects malformed provenance, copied payload and same-revision native source/copy/gap without merge", async () => {
  for (const mode of ["metadata", "sourceDigest", "marks", "copyDigest", "sourceId", "nativeSource", "nativeCopy", "nativeGap"]) {
    const f = await duplicateFixture("tip", mode), before = Y.encodeStateAsUpdate(f.doc);
    const outcome = f.controller.duplicate(f.source, f.placement, 4); outcome.catch(() => {});
    try {
      await settleDuplicate(f.controller); expect(f.controller.view).toMatchObject({ unknown: true });
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      await f.controller.check(); expect(f.controller.view.unknown).toBe(true);
      expect(f.calls.filter(call => call.body)).toHaveLength(1); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.close(); }
  }
});
test("duplicate requires unchanged full authority source, reviewed revision and exact gap before POST", async () => {
  for (const mode of ["source", "revision", "gap"]) {
    const f = await duplicateFixture("alert");
    try {
      if (mode === "source") f.text.insert(0, "Foreign edit");
      if (mode === "gap") f.placement.previousBlockId = null;
      await expect(f.controller.duplicate(f.source, f.placement, mode === "revision" ? 3 : 4)).rejects.toThrow("Review it again");
      expect(f.calls.filter(call => call.body)).toHaveLength(0);
    } finally { f.close(); }
  }
});
