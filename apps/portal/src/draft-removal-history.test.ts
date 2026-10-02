import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, editDraftLabel, type DocumentReplacementState, getDocumentBody } from "@ossie/shared";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { ySyncPlugin, ySyncPluginKey, yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import { documentBodyExtensions } from "./document-body-schema";
import { DraftSessionHistory } from "./draft-session-history";

function fixture() {
  const doc = new Y.Doc();
  const oldAsset = createId(), newAsset = createId();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId: oldAsset, width: 800, height: 600,
    instruction: "Open settings", altText: "Original description", sourceUrl: "https://example.test/settings", click: { x: .5, y: .5 }
  }]).state);
  const block = [...(doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>)][0]!;
  const stepId = block[0], text = block[1].get("altText");
  const actor = new ActorDraftUndo(doc);
  const history = new DraftSessionHistory(actor, () => { });
  const before: DocumentReplacementState = { assetId: oldAsset, annotations: [], altText: "Original description", decorative: false };
  const marked: DocumentReplacementState = {
    ...before, crop: { x: .1, y: .2, width: .7, height: .6 }, annotations: [{
      id: createId(), type: "highlight" as const, x: .1, y: .2, width: .2, height: .3, label: "Settings control"
    }]
  };
  const after: DocumentReplacementState = { assetId: newAsset, annotations: [], altText: "Original description", decorative: false };
  function apply(value: { assetId: string | null; annotations: typeof before.annotations; altText: string; decorative: boolean; crop?: typeof marked.crop }) {
    const clone = new Y.Doc();
    try {
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
      const target = (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
      const vector = Y.encodeStateVector(doc);
      clone.transact(() => {
        target.set("assetId", value.assetId);
        editDraftLabel(clone, { type: "step", id: stepId, field: "altText" }, value.altText, {});
        const annotations = target.get("annotations") as Y.Array<unknown>;
        if (annotations.length) annotations.delete(0, annotations.length);
        annotations.insert(0, value.annotations);
        if ("crop" in value) target.set("crop", value.crop); else target.delete("crop");
      }, {});
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(clone, vector), {});
      expect(block[1].get("altText")).toBe(text);
    } finally { clone.destroy(); }
  }
  const removal = (revision: number, beforeState = marked) => ({
    operationId: crypto.randomUUID(), stepId, sourceAssetId: beforeState.assetId, generation: 1, revision,
    createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64),
    history: { before: beforeState, after: { assetId: null as null, annotations: [] as [], altText: beforeState.altText, decorative: false as false } }
  });
  const replacement = (revision: number, beforeState = marked, afterState = after) => ({
    operationId: crypto.randomUUID(),
    stepId, sourceAssetId: beforeState.assetId, assetId: afterState.assetId, generation: 1, revision,
    createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64), history: { before: beforeState, after: afterState }
  });
  return {
    doc, actor, history, stepId, before, marked, after, apply, replacement, removal,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); }
  };
}


test("Save, Replace and Remove share the latest own screenshot guard through all inverses", async () => {
  const f = fixture();
  try {
    const { assetId: _a, ...before } = f.before, { assetId: _b, ...after } = f.marked;
    const save = {
      operationId: crypto.randomUUID(), stepId: f.stepId, assetId: f.before.assetId, changed: true,
      generation: 1, revision: 2, createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64), history: { before, after }
    };
    f.apply(f.marked); f.history.confirmAnnotation(save);
    const replace = f.replacement(3); f.apply(f.after); f.history.confirmReplacement(replace);
    const remove = f.removal(4, f.after); f.apply(remove.history.after); f.history.confirmRemoval(remove);
    const calls: { family: string, latest: string, source: string }[] = [];
    const ids = Array.from({ length: 6 }, () => crypto.randomUUID());
    const run = (direction: "undo" | "redo") => f.history.run(direction, async () => { throw new Error(); }, undefined, undefined, undefined,
      async (entry, direction, latest) => {
        calls.push({ family: "annotation", latest, source: entry.sourceOperationId });
        f.apply({ assetId: entry.assetId, ...(direction === "undo" ? entry.history!.before : entry.history!.after) });
        return { ...entry, operationId: ids[calls.length - 1]!, action: direction };
      },
      async (entry, direction, latest) => {
        calls.push({ family: "replacement", latest, source: entry.sourceOperationId });
        const source = direction === "undo" ? entry.history!.after : entry.history!.before;
        const dest = direction === "undo" ? entry.history!.before : entry.history!.after; f.apply(dest);
        return { ...entry, operationId: ids[calls.length - 1]!, action: direction, sourceAssetId: source.assetId, assetId: dest.assetId };
      },
      async (entry, direction, latest) => {
        calls.push({ family: "removal", latest, source: entry.sourceOperationId });
        const source = direction === "undo" ? entry.history!.after : entry.history!.before;
        const dest = direction === "undo" ? entry.history!.before : entry.history!.after; f.apply(dest);
        return { ...entry, operationId: ids[calls.length - 1]!, action: direction, sourceAssetId: source.assetId, assetId: dest.assetId };
      });
    for (const direction of ["undo", "undo", "undo", "redo", "redo", "redo"] as const) await run(direction);
    expect(calls.map(c => c.family)).toEqual(["removal", "replacement", "annotation", "annotation", "replacement", "removal"]);
    expect(calls.map(c => c.latest)).toEqual([remove.operationId, ...ids.slice(0, 5)]);
    expect(calls.map(c => c.source)).toEqual([remove.operationId, replace.operationId, save.operationId, save.operationId, replace.operationId, remove.operationId]);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, annotations: [], altText: f.after.altText });
    f.history.confirmRemoval(remove); expect(f.history.undo).toHaveLength(3);
  } finally { f.destroy(); }
});

test("hidden native alt Undo and Redo do not reattach the removed screenshot", async () => {
  const f = fixture(); try {
    const removal = f.removal(2, f.before); f.apply(removal.history.after); f.history.confirmRemoval(removal);
    f.actor.edit({ type: "step", id: f.stepId, field: "altText" }, "Hidden own description"); f.actor.stopCapturing();
    await f.history.run("undo", async () => { throw new Error(); });
    let draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, altText: f.before.altText });
    await f.history.run("redo", async () => { throw new Error(); });
    draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, altText: "Hidden own description" });
  } finally { f.destroy(); }
});

test("same-alt removal preserves native alt identity, while a rewritten inverse remains unavailable until Skip", async () => {
  for (const changed of [false, true]) {
    const f = fixture();
    try {
      f.apply(f.marked);
      f.actor.edit({ type: "step", id: f.stepId, field: "altText" }, "Own description");
      f.actor.stopCapturing();
      const before = { ...f.marked, altText: "Own description" };
      const after = { assetId: null as null, annotations: [] as [], altText: changed ? "Reviewed description" : "Own description", decorative: false as false };
      const receipt = f.removal(2, before);
      // A later peer semantic alt rewrite and canonical-equal inverse can replace IDs.
      f.apply(after);
      f.apply(after); f.history.confirmRemoval(receipt);
      await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined,
        async (entry) => {
          f.apply(entry.history!.before);
          return {
            ...entry, action: "undo", operationId: crypto.randomUUID(),
            sourceAssetId: null, assetId: before.assetId
          };
        });
      await f.history.run("undo", async () => { throw new Error(); });
      const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
      if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
      const step = draft.sections[0]!.blocks[0]!;
      if (step.type !== "step") throw new Error();
      expect(step.assetId).toBe(before.assetId);
      expect(step.altText).toBe(changed ? "Own description" : "Original description");
      if (changed) {
        expect(f.history.unavailable).toContain("remains in your history");
        expect(f.history.undo).toHaveLength(1);
        f.history.skip("undo");
        expect(f.history.undo).toHaveLength(0);
      } else {
        expect(f.history.unavailable).toBe("");
        await f.history.run("redo", async () => { throw new Error(); });
        const redone = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        if (redone.kind !== "document") throw new Error();
        expect(redone.sections[0]!.blocks[0]).toMatchObject({ assetId: before.assetId, altText: "Own description" });
      }
    } finally { f.destroy(); }
  }
});

test("removal history preserves a preceding native body binding and its own Undo/Redo", async () => {
  const f = fixture();
  try {
    f.apply(f.marked);
    f.actor.manager.addTrackedOrigin(ySyncPluginKey);
    const fragment = getDocumentBody(f.doc, f.stepId), schema = getSchema(documentBodyExtensions());
    let state = EditorState.create({ schema, doc: yXmlFragmentToProseMirrorRootNode(fragment, schema), plugins: [ySyncPlugin(fragment)] });
    const view = {
      get state() { return state; }, hasFocus: () => false,
      dispatch(transaction: Parameters<EditorState["apply"]>[0]) { state = state.apply(transaction); }
    } as unknown as EditorView;
    const binding = ySyncPluginKey.getState(state).binding;
    binding.initView(view);
    state = state.apply(state.tr.insertText("Own body prose", 1));
    binding._prosemirrorChanged(state.doc);
    f.actor.stopCapturing();
    binding.destroy();
    const receipt = f.removal(2);
    f.apply(receipt.history.after); f.history.confirmRemoval(receipt);
    await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined,
      async entry => {
        f.apply(entry.history!.before);
        return {
          ...entry, action: "undo", operationId: crypto.randomUUID(),
          sourceAssetId: null, assetId: f.marked.assetId
        };
      });
    await f.history.run("undo", async () => { throw new Error(); });
    let draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]!.body.content[0]).toEqual({ type: "paragraph", content: [] });
    await f.history.run("redo", async () => { throw new Error(); });
    draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]!.body.content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Own body prose" }] });
    expect(getDocumentBody(f.doc, f.stepId)).toBe(fragment);
  } finally { f.destroy(); }
});

test("evicted removal receipts cannot re-enter the bounded chronology and peer rejection retains the action until Skip", async () => {
  const f = fixture(); try {
    const first = f.removal(1, f.before); f.history.confirmRemoval(first);
    for (let revision = 2; revision <= 101; revision++) f.history.confirmRemoval(f.removal(revision, f.before));
    expect(f.history.undo).toHaveLength(100);
    f.history.confirmRemoval(first); expect(f.history.undo).toHaveLength(100);
    const top = f.history.undo.at(-1); if (top?.type !== "removal") throw new Error();
    await expect(f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {
        expect(latest).toBe(top.removal.operationId); expect(entry.sourceOperationId).toBe(top.removal.sourceOperationId);
        throw new Error("A peer changed this Step");
      })).rejects.toThrow("peer changed");
    expect(f.history.undo.at(-1)).toBe(top); expect(f.history.unavailable).toContain("skip");
    f.history.skip("undo"); expect(f.history.undo).toHaveLength(99);
  } finally { f.destroy(); }
});
