import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
const input = { assetId: createId(), altText: "References panel opens" };
import { DraftSessionHistory } from "./draft-session-history";

test("GIF insertion keeps original identity through own move recovery and a peer conflict", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  const gifId = createId(), placement = { sectionId: createId(), previousBlockId: null, nextBlockId: null };
  const created = {
    operationId: crypto.randomUUID(), action: "create" as const, gifId, placement,
    gifDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2
  };
  try {
    history.confirmGif(created);
    history.confirmMove({ operationId: crypto.randomUUID(), blockId: gifId, before: placement, after: placement, generation: 1, revision: 3 });
    const inverseId = crypto.randomUUID();
    await history.run("undo", async entry => ({ ...entry, operationId: inverseId }));
    await expect(history.run("undo", async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(created.operationId);
        expect(entry.gifDigest).toBe(created.gifDigest);
        expect(latest).toBe(inverseId);
        throw new Error("Another editor moved this Gif");
      })).rejects.toThrow("Another editor");
    expect(history.undo).toHaveLength(1);
    history.skip("undo");
    expect(history.undo).toHaveLength(0);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("legacy native Text insertion before and after a GIF remains undoable", async () => {
  const { createDocumentGif, insertDocumentText, decodeDraft } = await import("@ossie/shared");
  for (const side of ["before", "after"] as const) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    try {
      const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind !== "document") throw new Error();
      const sectionId = draft.sections[0]!.id, gifId = createId();
      createDocumentGif(doc, gifId, input, { sectionId, previousBlockId: null, nextBlockId: null }, {});
      const gif = (doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(gifId);
      const textId = insertDocumentText(doc, { sectionId, beforeBlockId: side === "before" ? gifId : null }, actor.origin);
      actor.stopCapturing();
      await history.run("undo", async () => { throw new Error("Unexpected move"); });
      expect(history.unavailable).toBe("");
      const undone = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (undone.kind !== "document") throw new Error();
      expect(undone.sections[0]!.blocks.map(block => block.id)).toEqual([gifId]);
      await history.run("redo", async () => { throw new Error("Unexpected move"); });
      expect(history.unavailable).toBe("");
      const redone = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (redone.kind !== "document") throw new Error();
      expect(redone.sections[0]!.blocks.map(block => block.id)).toEqual(side === "before" ? [textId, gifId] : [gifId, textId]);
      expect((doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(gifId)).toBe(gif);
    } finally { history.destroy(); actor.destroy(); doc.destroy(); }
  }
});

test("native history cannot move a GIF across retained blocks, Sections, or alter its lifecycle", async () => {
  const { createDocumentGif, insertDocumentText, createDocumentSection, moveDocumentBlock, documentBlockPlacement, decodeDraft } = await import("@ossie/shared");
  for (const change of ["text", "gif", "section", "lifecycle", "map"] as const) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    try {
      let draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind !== "document") throw new Error();
      const sectionId = draft.sections[0]!.id, gifId = createId(), secondId = createId();
      createDocumentGif(doc, gifId, input, { sectionId, previousBlockId: null, nextBlockId: null }, {});
      const textId = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
      createDocumentGif(doc, secondId, input, { sectionId, previousBlockId: textId, nextBlockId: null }, {});
      const destinationId = createId();
      createDocumentSection(doc, destinationId, "Review", { previousSectionId: sectionId, nextSectionId: null }, {});
      const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
      const gif = blocks.get(gifId)!;
      draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind !== "document") throw new Error();
      if (change === "lifecycle") doc.transact(() => gif.set("deleted", true), actor.origin);
      else if (change === "map") doc.transact(() => blocks.set(gifId, new Y.Map([["id", gifId], ["type", "gif"], ["deleted", false]])), actor.origin);
      else moveDocumentBlock(doc, {
        blockId: gifId, source: documentBlockPlacement(draft, gifId),
        destination: change === "section" ? { sectionId: destinationId, previousBlockId: null, nextBlockId: null } :
          { sectionId, previousBlockId: change === "text" ? textId : secondId, nextBlockId: change === "text" ? secondId : null },
      }, actor.origin);
      actor.stopCapturing();
      const state = Y.encodeStateAsUpdate(doc);
      await history.run("undo", async () => { throw new Error("Unexpected server move"); });
      expect(history.unavailable).toContain("remains in your history");
      expect(Y.encodeStateAsUpdate(doc)).toEqual(state);
      expect(history.undo).toHaveLength(1);
      history.skip("undo");
      expect(history.undo).toHaveLength(0);
    } finally { history.destroy(); actor.destroy(); doc.destroy(); }
  }
});

test("GIF creation, native title and own move Undo/Redo preserve the fixed map and peer summary", async () => {
  const { createDocumentGif, removeDocumentGif, restoreDocumentGif, createDocumentSection, moveDocumentBlock, decodeDraft, documentGifRecords, editDraftLabel } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id, destinationId = createId(), gifId = createId();
    createDocumentSection(doc, destinationId, "Review", { previousSectionId: sectionId, nextSectionId: null }, {});
    const placement = { sectionId, previousBlockId: null, nextBlockId: null };
    createDocumentGif(doc, gifId, input, placement, {});
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, gif = blocks.get(gifId);
    const originalId = crypto.randomUUID();
    history.confirmGif({ operationId: originalId, sourceOperationId: null, action: "create", gifId, placement, gifDigest: "a".repeat(64), generation: 1, revision: 2 });
    actor.edit({ type: "draft", field: "title" }, "Own guide title");
    actor.stopCapturing();
    const destination = { sectionId: destinationId, previousBlockId: null, nextBlockId: null };
    moveDocumentBlock(doc, { blockId: gifId, source: placement, destination }, {});
    history.confirmMove({ operationId: crypto.randomUUID(), blockId: gifId, before: placement, after: destination, generation: 1, revision: 4 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Peer introduction", {});
    let revision = 4;
    const run = (direction: "undo" | "redo") => history.run(direction, async entry => {
      moveDocumentBlock(doc, { blockId: gifId, source: direction === "undo" ? entry.after : entry.before, destination: direction === "undo" ? entry.before : entry.after }, {});
      return { ...entry, operationId: crypto.randomUUID(), revision: ++revision };
    }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, async entry => {
      expect(entry.sourceOperationId).toBe(originalId);
      if (direction === "undo") removeDocumentGif(doc, gifId, entry.placement, {});
      else restoreDocumentGif(doc, gifId, entry.placement, {});
      return { ...entry, action: direction === "undo" ? "remove" : "restore", operationId: crypto.randomUUID(), revision: ++revision };
    });
    await run("undo"); await run("undo"); await run("undo");
    expect(documentGifRecords(doc)[0]).toMatchObject({ deleted: true, gif: { id: gifId, type: "gif", ...input } });
    await run("redo"); await run("redo"); await run("redo");
    expect(blocks.get(gifId)).toBe(gif);
    const current = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(current.title).toBe("Own guide title");
    expect(current.summary).toBe("Peer introduction");
    if (current.kind !== "document") throw new Error();
    expect(current.sections[1]!.blocks[0]).toEqual({ id: gifId, type: "gif", ...input });
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("ordinary Gif deletion is its own actor group and keeps its original direction through Undo/Redo", async () => {
  const { createDocumentGif, removeDocumentGif, restoreDocumentGif, decodeDraft, editDraftLabel, documentGifRecords } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const gifId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentGif(doc, gifId, input, placement, {}); // Created by another actor; no local insertion group.
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, originalMap = blocks.get(gifId);
    actor.edit({ type: "draft", field: "title" }, "Own revised title");
    actor.stopCapturing();
    removeDocumentGif(doc, gifId, placement, {});
    const deletionId = crypto.randomUUID();
    history.confirmGif({ operationId: deletionId, sourceOperationId: null, action: "delete", gifId, placement, gifDigest: "a".repeat(64), generation: 1, revision: 3 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Independent peer Summary", {});
    let revision = 3;
    const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, actualDirection) => {
        expect(entry.action).toBe("delete");
        expect(entry.sourceOperationId).toBe(deletionId);
        if (actualDirection === "undo") restoreDocumentGif(doc, gifId, entry.placement, {});
        else removeDocumentGif(doc, gifId, entry.placement, {});
        return { ...entry, action: actualDirection === "undo" ? "restore" : "remove", operationId: crypto.randomUUID(), revision: ++revision };
      });
    expect(history.undo).toHaveLength(2);
    await run("undo");
    expect(documentGifRecords(doc)[0]!.deleted).toBe(false);
    await run("undo");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    await run("redo"); await run("redo");
    expect(documentGifRecords(doc)[0]!.deleted).toBe(true);
    await run("undo");
    expect(blocks.get(gifId)).toBe(originalMap);
    const saved = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(saved.summary).toBe("Independent peer Summary");
    expect(saved.title).toBe("Own revised title");
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});
