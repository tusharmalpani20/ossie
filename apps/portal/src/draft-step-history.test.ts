import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

test("Step insertion history retains original creation identity and the latest own structural guard on conflict", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  const stepId = createId();
  const placement = { sectionId: createId(), previousBlockId: null, nextBlockId: null };
  const created = {
    operationId: crypto.randomUUID(), action: "create" as const, stepId, placement,
    stepDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2
  };
  try {
    history.confirmStep(created);
    const moved = { operationId: crypto.randomUUID(), blockId: stepId, before: placement, after: placement, generation: 1, revision: 3 };
    history.confirmMove(moved);
    const inverseId = crypto.randomUUID();
    await history.run("undo", async entry => ({ ...entry, operationId: inverseId }));
    await expect(history.run("undo", async () => { throw new Error("Unexpected move"); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(created.operationId);
        expect(entry.stepDigest).toBe(created.stepDigest);
        expect(latest).toBe(inverseId);
        throw new Error("Another editor changed this Step");
      })).rejects.toThrow("Another editor");
    expect(history.undo).toHaveLength(1);
    expect(history.unavailable).toContain("remains in history");
    history.skip("undo");
    expect(history.undo).toHaveLength(0);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("Step insertion, native title/body, own move and Library attachment Undo/Redo retain nested identities", async () => {
  const {
    createDocumentStep, removeDocumentStep, restoreDocumentStep, initialDocumentStep,
    createDocumentSection, insertDocumentText, moveDocumentBlock, getDocumentBody,
    decodeDraft, editDraftLabel, documentStepRecords,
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
    const stepId = createId(), placement = { sectionId, previousBlockId: null, nextBlockId: neighbor };
    createDocumentStep(doc, stepId, "Open settings", placement, {});
    const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
    const containers = [block, block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")];
    const originalId = crypto.randomUUID();
    history.confirmStep({
      operationId: originalId, sourceOperationId: null, action: "create", stepId,
      placement, stepDigest: "a".repeat(64), generation: 1, revision: 2
    });
    actor.edit({ type: "step", id: stepId, field: "title" }, "Own instruction");
    actor.stopCapturing();
    const fragment = getDocumentBody(doc, stepId), schema = getSchema(documentBodyExtensions());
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
    moveDocumentBlock(doc, { blockId: stepId, source: placement, destination }, {});
    const moveId = crypto.randomUUID();
    history.confirmMove({ operationId: moveId, blockId: stepId, before: placement, after: destination, generation: 1, revision: 5 });
    const assetId = createId();
    function image(attached: boolean) {
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
        const target = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
        target.set("assetId", attached ? assetId : null);
        editDraftLabel(copy, { type: "step", id: stepId, field: "altText" }, attached ? "Settings screenshot" : "", {});
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(copy, Y.encodeStateVector(doc)), {});
      } finally { copy.destroy(); }
    }
    image(true);
    history.confirmAttachment({
      operationId: crypto.randomUUID(), stepId, assetId, generation: 1, revision: 6,
      stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z", history: {
        before: { assetId: null, annotations: [], altText: "", decorative: false },
        after: { assetId, annotations: [], altText: "Settings screenshot", decorative: false },
      }
    });
    editDraftLabel(doc, { type: "draft", field: "summary" }, "Peer introduction", {});
    const inverseMoveId = crypto.randomUUID(), inverseStepId = crypto.randomUUID();
    const run = (direction: "undo" | "redo") => history.run(direction,
      async entry => {
        moveDocumentBlock(doc, {
          blockId: stepId,
          source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after
        }, {});
        return { ...entry, operationId: direction === "undo" ? inverseMoveId : crypto.randomUUID() };
      }, undefined, undefined, undefined, undefined, undefined, undefined,
      async entry => {
        image(direction === "redo");
        return {
          ...entry, sourceAssetId: direction === "undo" ? assetId : null,
          assetId: direction === "undo" ? null : assetId, action: direction, operationId: crypto.randomUUID()
        };
      }, undefined,
      async (entry, _direction, latest) => {
        expect(entry.sourceOperationId).toBe(originalId);
        expect(entry.action).toBe("create");
        expect(latest).toBe(direction === "undo" ? inverseMoveId : inverseStepId);
        const record = documentStepRecords(doc).find(record => record.id === stepId)!;
        expect(record.step).toEqual(initialDocumentStep(stepId, "Open settings"));
        if (direction === "undo") removeDocumentStep(doc, stepId, placement, {});
        else restoreDocumentStep(doc, stepId, placement, {});
        return {
          ...entry, action: direction === "undo" ? "remove" : "restore", sourceOperationId: originalId,
          operationId: direction === "undo" ? inverseStepId : crypto.randomUUID()
        };
      });
    for (let i = 0; i < 5; i++) await run("undo");
    expect(documentStepRecords(doc).find(record => record.id === stepId)!.deleted).toBe(true);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("Peer introduction");
    for (let i = 0; i < 5; i++) await run("redo");
    const current = documentStepRecords(doc).find(record => record.id === stepId)!.step;
    expect(current.title).toBe("Own instruction");
    expect(current.assetId).toBe(assetId);
    expect(current.body.content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Own body prose" }] });
    expect([block, block.get("title"), block.get("altText"), block.get("body"), block.get("annotations")]).toEqual(containers);
    expect(getDocumentBody(doc, stepId)).toBe(fragment);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("Peer introduction");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("native Undo corrects invalid active Step prose but refuses hidden Step payload changes", async () => {
  const { createDocumentStep, removeDocumentStep, decodeDraft } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const stepId = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    createDocumentStep(doc, stepId, "Open settings", placement, {});
    const title = ((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!.get("title")) as Y.Text;
    doc.transact(() => title.insert(title.length, "x".repeat(1001)), actor.origin);
    actor.stopCapturing();
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    await history.run("undo", async () => { throw new Error(); });
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toHaveProperty("sections.0.blocks.0.title", "Open settings");
    actor.edit({ type: "step", id: stepId, field: "title" }, "Own rename");
    actor.stopCapturing();
    removeDocumentStep(doc, stepId, placement, {});
    const before = Y.encodeStateAsUpdate(doc);
    await history.run("undo", async () => { throw new Error(); });
    expect(history.unavailable).toContain("cannot be applied");
    expect(history.undo).toHaveLength(1);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});

test("deleted Step history reports completion only after its confirmed inverse and preserves deletion across Redo", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  const operation = {
    operationId: crypto.randomUUID(), action: "delete" as const, stepId: createId(),
    placement: { sectionId: createId(), previousBlockId: null, nextBlockId: null },
    stepDigest: "a".repeat(64), sourceOperationId: null, generation: 1, revision: 2,
  };
  try {
    history.confirmStep(operation);
    let resolve!: (value: typeof operation) => void;
    let completed = false;
    const receipt = new Promise<typeof operation>(accept => { resolve = accept; });
    const run = (inverse: () => Promise<typeof operation>, direction: "undo" | "redo" = "undo") => history.run(direction,
      async () => { throw new Error("Unexpected move"); }, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, inverse);
    const pending = run(() => receipt).then(result => { completed = true; return result; });
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(history.busy).toBe(true);
    resolve({ ...operation, operationId: crypto.randomUUID(), revision: 3 });
    const restored = await pending;
    expect(restored?.type).toBe("step");
    expect(restored?.type === "step" && restored.step.action).toBe("delete");
    const redone = await run(async () => ({ ...operation, operationId: crypto.randomUUID(), revision: 4 }), "redo");
    expect(redone?.type === "step" && redone.step.action).toBe("delete");
    await expect(run(async () => { throw new Error("A peer changed this Step"); })).rejects.toThrow("A peer changed");
    expect(history.undo).toHaveLength(1);
    expect(history.unavailable).toContain("remains in history");
  } finally { history.destroy(); actor.destroy(); doc.destroy(); }
});
