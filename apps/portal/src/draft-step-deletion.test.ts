import { legacyParagraph } from './test-legacy-body';
import { expect, test, spyOn } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createId, createDocumentStep, decodeDraft, documentStepRecords, removeDocumentStep, restoreDocumentStep, ActorDraftUndo, type DocumentStep, type DocumentStepProposal } from "@ossie/shared";
import { api, ApiError } from "./api";
import { DraftStepController } from "./draft-step-controller";
import { DraftSessionHistory } from "./draft-session-history";
async function hash(step: DocumentStep) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(step))))].map(b => b.toString(16).padStart(2, "0")).join(""); }
function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "Peer summary").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document") throw new Error();
  const stepId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentStep(doc, stepId, "Instruction", placement, {});
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
  const title = block.get("title") as Y.Text; title.delete(0, title.length); title.insert(0, "  Reviewed instruction  ");
  block.set("sourceUrl", "https://example.com/workflow");
  const paragraph = legacyParagraph(block.get("body") as Y.XmlFragment), text = new Y.XmlText(); paragraph.insert(0, [text]); text.insert(0, "Reviewed body", { bold: {} });
  block.set("assetId", createId()); block.set("decorative", true);
  (block.get("altText") as Y.Text).insert(0, "Reviewed screenshot");
  block.set("crop", { x: 0.1, y: 0.2, width: 0.7, height: 0.6 });
  (block.get("annotations") as Y.Array<unknown>).insert(0, [{ id: createId(), type: "highlight", x: 0.2, y: 0.3, width: 0.2, height: 0.2, label: "Reviewed mark" }]);
  const step = documentStepRecords(doc)[0]!.step;
  const content = { id: createId(), projectId: createId(), kind: "document" as const, title: "Guide", generation: 1, revision: 3 };
  const current = () => ({ content, draft: decodeDraft(Y.encodeStateAsUpdate(doc)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function saved(id: string, action = "delete", generation = 1, malformed = "") {
    const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    try {
      if (malformed !== "lifecycle") removeDocumentStep(copy, stepId, placement, {});
      if (malformed === "payload") (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!.set("sourceUrl", null);
      const operation = { operationId: id, action, stepId, placement, stepDigest: await hash(step), sourceOperationId: null, generation: 1, revision: 4 };
      if (malformed === "extra") Object.assign(operation, { extra: true });
      if (malformed === "digest") operation.stepDigest = "0".repeat(64);
      if (malformed === "revision") operation.revision = 5;
      if (malformed === "source") operation.sourceOperationId = crypto.randomUUID() as never;
      return { ...current(), content: { ...content, generation, revision: 4 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"), operation };
    } finally { copy.destroy(); }
  }
  return { doc, stepId, step, placement, content, current, saved };
}
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++) await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }
function controller(f: ReturnType<typeof fixture>, request: typeof api, old = () => {}, flush = async () => {}) { return new DraftStepController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => {}, async () => {}, () => true, flush, request, () => {}, () => true, old); }

test("Step deletion freezes the exact full review before async work and checks lost success once", async () => {
  const f = fixture(); let posts = 0, gets = 0, id = "", release = () => {};
  const request = (async (path: string, body?: DocumentStepProposal) => {
    if (path.endsWith(f.content.id)) return f.current();
    if (body) { posts++; id = path.split("/").at(-1)!; expect(body).toEqual({ generation: 1, action: "delete", stepId: f.stepId, title: null, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null }); throw new ApiError("Lost acknowledgement"); }
    gets++; expect(path).toBe(`/api/contents/${f.content.id}/step-operations/${id}?generation=1`); return f.saved(id);
  }) as typeof api;
  const c = controller(f, request, undefined, () => new Promise<void>(r => { release = r; }));
  const review = structuredClone(f.step);
  try {
    const pending = c.delete(f.stepId, f.placement, 3, review).catch(reason => reason);
    review.title = "Caller changed copy"; review.sourceUrl = null; release();
    await until(() => c.view.unknown); c.dismissError(); expect(c.view.unknown).toBe(true); await c.check();
    expect((await pending).action).toBe("delete"); expect(posts).toBe(1); expect(gets).toBe(1);
    expect(documentStepRecords(f.doc)[0]!.step).toEqual(f.step); expect(documentStepRecords(f.doc)[0]!.deleted).toBe(true);
  } finally { c.destroy(); f.doc.destroy(); }
});

test("Step deletion rejects malformed receipt and retained full payload before any merge", async () => {
  for (const malformed of ["extra", "digest", "source", "revision", "payload", "lifecycle"]) {
    const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split("/").at(-1)!, "delete", 1, malformed)) as typeof api;
    const c = controller(f, request), pending = c.delete(f.stepId, f.placement, 3, f.step).catch(reason => reason);
    try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("Step delete review flushes and freezes authoritative revision, payload and gap", async () => {
  const f = fixture(); let flushed = false;
  const request = (async (path: string, body?: DocumentStepProposal) => {
    expect(flushed).toBe(true);
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 5 } };
    expect(body!.expectedRevision).toBe(3); throw new ApiError("Reviewed Draft changed", 409);
  }) as typeof api;
  const c = controller(f, request, undefined, async () => { flushed = true; });
  try { const review = await c.reviewDeletion(f.stepId); expect(review.revision).toBe(5); expect(review.placement).toEqual(f.placement); expect(review.draft).toHaveProperty("sections.0.blocks.0", f.step); await expect(c.delete(f.stepId, f.placement, 3, f.step)).rejects.toThrow("Reviewed Draft changed"); }
  finally { c.destroy(); f.doc.destroy(); }
});

test("Step delete absence ends exact attempt without resending", async () => {
  const f = fixture(); let posts = 0;
  const request = (async (path: string, body?: unknown) => { if (path.endsWith(f.content.id)) return f.current(); if (body) { posts++; throw new ApiError("Lost"); } return f.current(); }) as typeof api;
  const c = controller(f, request), pending = c.delete(f.stepId, f.placement, 3, f.step).catch(reason => reason);
  try { await until(() => c.view.unknown); await c.check(); expect(await pending).toBeInstanceOf(Error); expect(c.view).toMatchObject({ unknown: false, conflict: true }); expect(posts).toBe(1); }
  finally { c.destroy(); f.doc.destroy(); }
});

test("known different Step generation fences before deferred receipt digest", async () => {
  const f = fixture(), value = await f.saved("unused", "delete", 2), digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(f.step)));
  let stale = false, hashing = false, release = (_v: ArrayBuffer) => {};
  const request = (async (path: string) => path.endsWith(f.content.id) ? f.current() : { ...value, operation: { ...value.operation, operationId: path.split("/").at(-1)! } }) as typeof api;
  const c = controller(f, request, () => { stale = true; });
  const spy = spyOn(crypto.subtle, "digest").mockImplementation(() => { hashing = true; return new Promise<ArrayBuffer>(r => { release = r; }); });
  let pending: Promise<any> | undefined;
  try { pending = c.delete(f.stepId, f.placement, 3, f.step).catch(reason => reason); await until(() => hashing); expect(stale).toBe(true); release(digest); expect((await pending).message).toContain("earlier Draft"); }
  finally { spy.mockRestore(); release(digest); c.destroy(); await pending; f.doc.destroy(); }
});

test("original Step delete is a distinct chronological group with reversed inverse orientation", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
  const id = crypto.randomUUID();
  try {
    removeDocumentStep(f.doc, f.stepId, f.placement, {});
    history.confirmStep({ operationId: id, sourceOperationId: null, action: "delete", stepId: f.stepId, placement: f.placement, stepDigest: await hash(f.step), generation: 1, revision: 4 });
    const c = controller(f, (async (path: string, body?: DocumentStepProposal) => { if (path.endsWith(f.content.id)) return f.current(); expect(body!.action).toBe("restore"); expect(body!.sourceOperationId).toBe(id); throw new ApiError("Stop inverse", 409); }) as typeof api);
    await expect(history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, (entry, direction, latest) => c.inverse(entry, direction, latest))).rejects.toThrow("Stop inverse");
    expect(history.undo).toHaveLength(1); c.destroy();
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});

test("Step original-delete history interleaves native title Undo/Redo without changing source or containers", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
  const block = (f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.stepId)!;
  const identities = [block, block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")];
  const source = crypto.randomUUID(); let revision = 5;
  try {
    actor.edit({ type: "step", id: f.stepId, field: "title" }, "Own pre-delete title"); actor.stopCapturing();
    removeDocumentStep(f.doc, f.stepId, f.placement, {});
    history.confirmStep({ operationId: source, sourceOperationId: null, action: "delete", stepId: f.stepId, placement: f.placement, stepDigest: "a".repeat(64), generation: 1, revision: 5 });
    const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, actualDirection, latest) => {
        expect(entry.action).toBe("delete"); expect(entry.sourceOperationId).toBe(source); expect(entry.stepDigest).toBe("a".repeat(64)); expect(latest).toBe(entry.operationId);
        if (actualDirection === "undo") restoreDocumentStep(f.doc, f.stepId, f.placement, {});
        else removeDocumentStep(f.doc, f.stepId, f.placement, {});
        return { ...entry, operationId: crypto.randomUUID(), action: actualDirection === "undo" ? "restore" as const : "remove" as const, revision: ++revision };
      });
    await run("undo"); await run("undo");
    expect(documentStepRecords(f.doc)[0]!.step.title).toBe(f.step.title);
    await run("redo"); await run("redo");
    expect(documentStepRecords(f.doc)[0]!).toMatchObject({ deleted: true, step: { title: "Own pre-delete title", assetId: f.step.assetId, crop: f.step.crop, annotations: f.step.annotations } });
    expect([block, block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")]).toEqual(identities);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe("Peer summary");
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});

test("deletion static full snapshot digest binds newer current and earlier-generation receipts", async () => {
  for (const generation of [1, 2]) for (const malformed of ["", "digest"]) {
    const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      if (path.endsWith(f.content.id)) return f.current();
      const value = await f.saved(path.split("/").at(-1)!, "delete", generation, malformed);
      value.content.revision = 6;
      return value;
    }) as typeof api;
    const c = controller(f, request), pending = c.delete(f.stepId, f.placement, 3, f.step).catch(reason => reason);
    try {
      if (malformed) { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
      else if (generation === 2) { expect((await pending).message).toContain("earlier Draft"); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
      else { expect((await pending).action).toBe("delete"); expect(documentStepRecords(f.doc)[0]!.deleted).toBe(true); }
    } finally { c.destroy(); await pending; f.doc.destroy(); }
  }
});

test("same-revision Step restoration verifies actual visible placement before applying receipt state", async () => {
  const { createDocumentSection } = await import("@ossie/shared");
  const f = fixture(), beforePayload = structuredClone(f.step);
  removeDocumentStep(f.doc, f.stepId, f.placement, {});
  const before = Y.encodeStateAsUpdate(f.doc), sourceOperationId = crypto.randomUUID();
  const entry = { operationId: sourceOperationId, sourceOperationId, action: "delete" as const, stepId: f.stepId, placement: f.placement, stepDigest: await hash(beforePayload), generation: 1, revision: 4 };
  const request = (async (path: string) => {
    if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 4 } };
    const copy = new Y.Doc(); Y.applyUpdate(copy, before);
    try {
      const sectionId = createId();
      createDocumentSection(copy, sectionId, "Another Section", { previousSectionId: f.placement.sectionId, nextSectionId: null }, {});
      restoreDocumentStep(copy, f.stepId, { sectionId, previousBlockId: null, nextBlockId: null }, {});
      expect(documentStepRecords(copy)[0]!.step).toEqual(beforePayload);
      return { content: { ...f.content, revision: 5 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { ...entry, operationId: path.split("/").at(-1)!, sourceOperationId, action: "restore", revision: 5 } };
    } finally { copy.destroy(); }
  }) as typeof api;
  const c = controller(f, request), pending = c.inverse(entry, "undo", sourceOperationId).catch(reason => reason);
  try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
  finally { c.destroy(); await pending; f.doc.destroy(); }
});
