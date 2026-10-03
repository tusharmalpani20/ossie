import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

test("Header insertion retains its original receipt across own move inverses and a guarded conflict", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  const headerId = createId(), placement = { sectionId: createId(), previousBlockId: null, nextBlockId: null };
  const created = {
    operationId: crypto.randomUUID(), action: "create" as const, headerId, placement,
    headerDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2
  };
  try {
    history.confirmHeader(created);
    history.confirmMove({ operationId: crypto.randomUUID(), blockId: headerId, before: placement, after: placement, generation: 1, revision: 3 });
    const inverseId = crypto.randomUUID();
    await history.run("undo", async entry => ({ ...entry, operationId: inverseId }));
    await expect(history.run("undo", async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(created.operationId);
        expect(entry.headerDigest).toBe(created.headerDigest);
        expect(latest).toBe(inverseId);
        throw new Error("Another editor changed this Header");
      })).rejects.toThrow("Another editor");
    expect(history.undo).toHaveLength(1);
    history.skip("undo");
    expect(history.undo).toHaveLength(0);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("Header insertion, native title and own move Undo/Redo preserve the bodyless map and peer summary", async () => {
  const { createDocumentHeader, removeDocumentHeader, restoreDocumentHeader, createDocumentSection,
    moveDocumentBlock, decodeDraft, documentHeaderRecords, editDraftLabel } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id, destinationId = createId(), headerId = createId();
    createDocumentSection(doc, destinationId, "Review", { previousSectionId: sectionId, nextSectionId: null }, {});
    const placement = { sectionId, previousBlockId: null, nextBlockId: null };
    createDocumentHeader(doc, headerId, "References", placement, {});
    const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(headerId)!;
    const title = block.get("title");
    const originalId = crypto.randomUUID();
    history.confirmHeader({
      operationId: originalId, sourceOperationId: null, action: "create", headerId,
      placement, headerDigest: "a".repeat(64), generation: 1, revision: 2
    });
    actor.edit({ type: "header", id: headerId, field: "title" }, "Own references");
    actor.stopCapturing();
    const destination = { sectionId: destinationId, previousBlockId: null, nextBlockId: null };
    moveDocumentBlock(doc, { blockId: headerId, source: placement, destination }, {});
    history.confirmMove({ operationId: crypto.randomUUID(), blockId: headerId, before: placement, after: destination, generation: 1, revision: 4 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Peer introduction", {});
    let revision = 4;
    const run = (direction: "undo" | "redo") => history.run(direction,
      async entry => {
        moveDocumentBlock(doc, {
          blockId: headerId, source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after
        }, {});
        return { ...entry, operationId: crypto.randomUUID(), revision: ++revision };
      }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async entry => {
        expect(entry.sourceOperationId).toBe(originalId);
        if (direction === "undo") removeDocumentHeader(doc, headerId, entry.placement, {});
        else restoreDocumentHeader(doc, headerId, entry.placement, {});
        return { ...entry, action: direction === "undo" ? "remove" : "restore", operationId: crypto.randomUUID(), revision: ++revision };
      });
    await run("undo"); await run("undo"); await run("undo");
    expect(documentHeaderRecords(doc)[0]).toMatchObject({ deleted: true, header: { title: "References" } });
    await run("redo"); await run("redo"); await run("redo");
    expect(block.get("title")).toBe(title);
    expect(block.has("body")).toBe(false);
    const current = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(current.summary).toBe("Peer introduction");
    if (current.kind !== "document") throw new Error();
    expect(current.sections[1]!.blocks[0]).toEqual({ id: headerId, type: "header", title: "Own references" });
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("native Header Undo corrects an invalid active title but cannot mutate a hidden title", async () => {
  const { createDocumentHeader, removeDocumentHeader, decodeDraft } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const headerId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentHeader(doc, headerId, "References", placement, {});
    const title = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(headerId)!.get("title") as Y.Text;
    doc.transact(() => { title.delete(0, title.length); title.insert(0, "x".repeat(1001)); }, actor.origin);
    actor.stopCapturing();
    await history.run("undo", async () => { throw new Error(); });
    expect(title.toString()).toBe("References");
    actor.edit({ type: "header", id: headerId, field: "title" }, "Own references");
    actor.stopCapturing();
    removeDocumentHeader(doc, headerId, placement, {});
    await history.run("undo", async () => { throw new Error(); });
    expect(title.toString()).toBe("Own references");
    expect(history.unavailable).toContain("remains in");
    history.skip("undo");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("native Header title Undo preserves a second actor's appended characters", async () => {
  const { createDocumentHeader, decodeDraft, getDraftLabel } = await import("@ossie/shared");
  const doc = new Y.Doc(), peer = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const headerId = createId();
    createDocumentHeader(doc, headerId, "References", { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    const path = { type: "header" as const, id: headerId, field: "title" as const };
    actor.edit(path, "Own references");
    actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const peerTitle = getDraftLabel(peer, path);
    peerTitle.insert(peerTitle.length, " and peer links");
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    await history.run("undo", async () => { throw new Error(); });
    expect(getDraftLabel(doc, path).toString()).toBe("References and peer links");
    await history.run("redo", async () => { throw new Error(); });
    expect(getDraftLabel(doc, path).toString()).toBe("Own references and peer links");
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); peer.destroy(); doc.destroy(); }
});

test("ordinary Header deletion is its own actor group and keeps its original direction through Undo/Redo", async () => {
  const { createDocumentHeader, removeDocumentHeader, restoreDocumentHeader, decodeDraft, editDraftLabel, documentHeaderRecords } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const headerId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentHeader(doc, headerId, "Peer-created heading", placement, {}); // Created by another actor; no local insertion group.
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, originalMap = blocks.get(headerId);
    actor.edit({ type: "draft", field: "title" }, "Own revised title");
    actor.stopCapturing();
    removeDocumentHeader(doc, headerId, placement, {});
    const deletionId = crypto.randomUUID();
    history.confirmHeader({ operationId: deletionId, sourceOperationId: null, action: "delete", headerId, placement, headerDigest: "a".repeat(64), generation: 1, revision: 3 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Independent peer Summary", {});
    let revision = 3;
    const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, actualDirection) => {
        expect(entry.action).toBe("delete");
        expect(entry.sourceOperationId).toBe(deletionId);
        if (actualDirection === "undo") restoreDocumentHeader(doc, headerId, entry.placement, {});
        else removeDocumentHeader(doc, headerId, entry.placement, {});
        return { ...entry, action: actualDirection === "undo" ? "restore" : "remove", operationId: crypto.randomUUID(), revision: ++revision };
      });
    expect(history.undo).toHaveLength(2);
    await run("undo");
    expect(documentHeaderRecords(doc)[0]!.deleted).toBe(false);
    await run("undo");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    await run("redo"); await run("redo");
    expect(documentHeaderRecords(doc)[0]!.deleted).toBe(true);
    await run("undo");
    expect(blocks.get(headerId)).toBe(originalMap);
    const saved = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(saved.summary).toBe("Independent peer Summary");
    expect(saved.title).toBe("Own revised title");
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});
