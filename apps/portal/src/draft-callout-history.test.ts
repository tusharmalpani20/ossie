import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

test("Callout insertion history retains original creation identity and the latest own structural guard on conflict", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  const blockId = createId();
  const placement = { sectionId: createId(), previousBlockId: null, nextBlockId: null };
  const created = {
    calloutType: "tip" as const,
    operationId: crypto.randomUUID(), action: "create" as const, blockId, placement,
    blockDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2
  };
  try {
    history.confirmCallout(created);
    const moved = { operationId: crypto.randomUUID(), blockId: blockId, before: placement, after: placement, generation: 1, revision: 3 };
    history.confirmMove(moved);
    const inverseId = crypto.randomUUID();
    await history.run("undo", async entry => ({ ...entry, operationId: inverseId }));
    await expect(history.run("undo", async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(created.operationId);
        expect(entry.blockDigest).toBe(created.blockDigest);
        expect(latest).toBe(inverseId);
        throw new Error("Another editor changed this Tip");
      })).rejects.toThrow("Another editor");
    expect(history.undo).toHaveLength(1);
    expect(history.unavailable).toContain("remains in history");
    history.skip("undo");
    expect(history.undo).toHaveLength(0);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("Tip body, own move and insertion Undo/Redo retain nested identities", async () => {
  const {
    createDocumentCallout, removeDocumentCallout, restoreDocumentCallout, initialDocumentCallout,
    createDocumentSection, insertDocumentText, moveDocumentBlock, getDocumentBody,
    decodeDraft, editDraftLabel, documentCalloutRecords,
  } = await import("@ossie/shared");
  const { getSchema } = await import("@tiptap/core");
  const { EditorState } = await import("@tiptap/pm/state");
  const { ySyncPlugin, ySyncPluginKey, yXmlFragmentToProseMirrorRootNode } = await import("@tiptap/y-tiptap");
  const { documentBodyExtensions } = await import("./document-body-schema");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id, destinationId = createId();
    createDocumentSection(doc, destinationId, "Review", { previousSectionId: sectionId, nextSectionId: null }, {});
    const neighbor = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
    const blockId = createId(), placement = { sectionId, previousBlockId: null, nextBlockId: neighbor };
    createDocumentCallout(doc, blockId, "tip", placement, {});
    const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(blockId)!;
    const containers = [block, block.get("body")];
    const originalId = crypto.randomUUID();
    history.confirmCallout({
      operationId: originalId, sourceOperationId: null, action: "create", blockId,
      placement, calloutType: "tip", blockDigest: "a".repeat(64), generation: 1, revision: 2
    });
    const fragment = getDocumentBody(doc, blockId), schema = getSchema(documentBodyExtensions());
    let state = EditorState.create({ schema, doc: yXmlFragmentToProseMirrorRootNode(fragment, schema), plugins: [ySyncPlugin(fragment)] });
    const view = {
      get state() { return state; }, hasFocus: () => false,
      dispatch(transaction: Parameters<typeof state.apply>[0]) { state = state.apply(transaction); }
    } as unknown as import("@tiptap/pm/view").EditorView;
    const binding = ySyncPluginKey.getState(state).binding;
    binding.initView(view);
    state = state.apply(state.tr.insertText("Own body prose", 1));
    binding._prosemirrorChanged(state.doc);
    actor.stopCapturing(); binding.destroy();
    const destination = { sectionId: destinationId, previousBlockId: null, nextBlockId: null };
    moveDocumentBlock(doc, { blockId: blockId, source: placement, destination }, {});
    const moveId = crypto.randomUUID();
    history.confirmMove({ operationId: moveId, blockId: blockId, before: placement, after: destination, generation: 1, revision: 5 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Peer introduction", {});
    const inverseMoveId = crypto.randomUUID(), inverseStepId = crypto.randomUUID();
    const run = (direction: "undo" | "redo") => history.run(direction,
      async entry => {
        moveDocumentBlock(doc, {
          blockId: blockId,
          source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after
        }, {});
        return { ...entry, operationId: direction === "undo" ? inverseMoveId : crypto.randomUUID() };
      }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(originalId);
        expect(entry.action).toBe("create");
        expect(entry.calloutType).toBe("tip");
        expect(latest).toBe(direction === "undo" ? inverseMoveId : inverseStepId);
        const record = documentCalloutRecords(doc).find(record => record.id === blockId)!;
        expect(record.block).toEqual(initialDocumentCallout(blockId, "tip"));
        if (direction === "undo") removeDocumentCallout(doc, blockId, placement, {});
        else restoreDocumentCallout(doc, blockId, placement, {});
        return {
          ...entry, action: direction === "undo" ? "remove" : "restore", sourceOperationId: originalId,
          operationId: direction === "undo" ? inverseStepId : crypto.randomUUID()
        };
      });
    for (let i = 0; i < 3; i++) await run("undo");
    expect(documentCalloutRecords(doc).find(record => record.id === blockId)!.deleted).toBe(true);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("Peer introduction");
    for (let i = 0; i < 3; i++) await run("redo");
    const current = documentCalloutRecords(doc).find(record => record.id === blockId)!.block;
    expect(current.body.content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Own body prose" }] });
    expect([block, block.get("body")]).toEqual(containers);
    expect(getDocumentBody(doc, blockId)).toBe(fragment);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("Peer introduction");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});


test("native callout Undo corrects invalid active body but refuses hidden body and type changes", async () => {
  const { createDocumentCallout, removeDocumentCallout, decodeDraft, getDocumentBody } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const id = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentCallout(doc, id, "alert", placement, {});
    const fragment = getDocumentBody(doc, id), paragraph = fragment.get(0) as Y.XmlElement;
    const text = new Y.XmlText();
    doc.transact(() => { paragraph.insert(0, [text]); text.insert(0, "x".repeat(100001)); }, actor.origin);
    actor.stopCapturing();
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    await history.run("undo", async () => { throw new Error(); });
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toHaveProperty("sections.0.blocks.0.type", "alert");
    doc.transact(() => { const next = new Y.XmlText(); next.insert(0, "Own prose"); paragraph.insert(0, [next]); }, actor.origin);
    actor.stopCapturing();
    removeDocumentCallout(doc, id, placement, {});
    const bytes = Y.encodeStateAsUpdate(doc);
    await history.run("undo", async () => { throw new Error(); });
    expect(history.unavailable).toContain("cannot be applied");
    expect(history.undo).toHaveLength(1);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("native callout body Undo preserves real peer characters in an actor-created text container", async () => {
  const { createDocumentCallout, decodeDraft, getDocumentBody } = await import("@ossie/shared");
  const { getSchema } = await import("@tiptap/core");
  const { EditorState } = await import("@tiptap/pm/state");
  const { ySyncPlugin, ySyncPluginKey, yXmlFragmentToProseMirrorRootNode } = await import("@tiptap/y-tiptap");
  const { documentBodyExtensions } = await import("./document-body-schema");
  const doc = new Y.Doc(), peer = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const id = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentCallout(doc, id, "alert", placement, {});
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const fragment = getDocumentBody(doc, id), schema = getSchema(documentBodyExtensions());
  let state = EditorState.create({ schema, doc: yXmlFragmentToProseMirrorRootNode(fragment, schema), plugins: [ySyncPlugin(fragment)] });
  const view = {
    get state() { return state; }, hasFocus: () => false,
    dispatch(transaction: Parameters<typeof state.apply>[0]) { state = state.apply(transaction); }
  } as unknown as import("@tiptap/pm/view").EditorView;
  const binding = ySyncPluginKey.getState(state).binding;
  binding.initView(view);
  try {
    state = state.apply(state.tr.insertText("Own detail", 1));
    binding._prosemirrorChanged(state.doc); actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const text = (getDocumentBody(peer, id).get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.insert(text.length, " Peer warning");
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer, Y.encodeStateVector(doc)), {});
    await history.run("undo", async () => { throw new Error(); });
    const body = () => getDocumentBody(doc, id).toString();
    expect(body()).toContain("Peer warning");
    expect(body()).not.toContain("Own detail");
    await history.run("redo", async () => { throw new Error(); });
    expect(body()).toContain("Own detail Peer warning");
    expect(getDocumentBody(doc, id)).toBe(fragment);
  } finally { binding.destroy(); history.destroy(); actor.destroy(); peer.destroy(); doc.destroy(); }
});

test("ordinary Callout deletion is its own actor group and keeps its original direction through Undo/Redo", async () => {
  const { createDocumentCallout, removeDocumentCallout, restoreDocumentCallout, decodeDraft, editDraftLabel, documentCalloutRecords } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const blockId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentCallout(doc, blockId, "alert", placement, {}); // Created by another actor; no local insertion group.
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, originalMap = blocks.get(blockId), originalBody = originalMap!.get("body");
    actor.edit({ type: "draft", field: "title" }, "Own revised title");
    actor.stopCapturing();
    removeDocumentCallout(doc, blockId, placement, {});
    const deletionId = crypto.randomUUID();
    history.confirmCallout({ operationId: deletionId, sourceOperationId: null, action: "delete", blockId, calloutType: "alert", placement, blockDigest: "a".repeat(64), generation: 1, revision: 3 });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Independent peer Summary", {});
    let revision = 3;
    const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, actualDirection) => {
        expect(entry.action).toBe("delete");
        expect(entry.sourceOperationId).toBe(deletionId);
        if (actualDirection === "undo") restoreDocumentCallout(doc, blockId, entry.placement, {});
        else removeDocumentCallout(doc, blockId, entry.placement, {});
        return { ...entry, action: actualDirection === "undo" ? "restore" : "remove", operationId: crypto.randomUUID(), revision: ++revision };
      });
    expect(history.undo).toHaveLength(2);
    await run("undo");
    expect(documentCalloutRecords(doc)[0]!.deleted).toBe(false);
    await run("undo");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    await run("redo"); await run("redo");
    expect(documentCalloutRecords(doc)[0]!.deleted).toBe(true);
    await run("undo");
    expect(blocks.get(blockId)).toBe(originalMap);
    expect(blocks.get(blockId)!.get("body")).toBe(originalBody);
    const saved = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(saved.summary).toBe("Independent peer Summary");
    expect(saved.title).toBe("Own revised title");
    expect(history.unavailable).toBe("");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});
