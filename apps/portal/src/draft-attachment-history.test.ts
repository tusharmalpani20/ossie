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
  const attachment = (revision: number, hiddenAlt = "Hidden description", afterState = after) => ({
    operationId: crypto.randomUUID(), stepId, assetId: afterState.assetId, generation: 1, revision,
    createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64),
    history: { before: { assetId: null as null, annotations: [] as [], altText: hiddenAlt, decorative: false as false }, after: afterState }
  });
  const replacement = (revision: number, beforeState = marked, afterState = after) => ({
    operationId: crypto.randomUUID(),
    stepId, sourceAssetId: beforeState.assetId, assetId: afterState.assetId, generation: 1, revision,
    createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64), history: { before: beforeState, after: afterState }
  });
  return {
    doc, actor, history, stepId, before, marked, after, apply, replacement, removal, attachment,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); }
  };
}



test("Remove, Attach, Save and Replace share one guard through chronological Undo and Redo", async () => {
  const f = fixture(); try {
    const remove = f.removal(2, f.before); f.apply(remove.history.after); f.history.confirmRemoval(remove);
    const attach = f.attachment(3, f.before.altText); f.apply(attach.history.after); f.history.confirmAttachment(attach);
    const { assetId: asset, ...before } = f.after;
    const marked = { ...f.marked, assetId: asset }; const { assetId: _marked, ...after } = marked;
    const save = {      
operationId: crypto.randomUUID(), stepId: f.stepId, assetId: asset, generation: 1, revision: 4, changed: true,
      stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z", history: { before, after }    
};
    f.apply(marked); f.history.confirmAnnotation(save);
    const replace = f.replacement(5, marked, { ...f.after, assetId: createId() }); f.apply(replace.history.after); f.history.confirmReplacement(replace);
    const calls: { family: string, source: string, latest: string }[] = []; const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
    const inverse = (family: string) => (async (entry: any, direction: "undo" | "redo", latest: string) => {
      calls.push({ family, source: entry.sourceOperationId, latest });
      const source = direction === "undo" ? entry.history.after : entry.history.before;
      const destination = direction === "undo" ? entry.history.before : entry.history.after;
      f.apply(family === "annotation" ? { assetId: entry.assetId, ...destination } : destination);
      return {        
...entry, operationId: ids[calls.length - 1]!, action: direction,
        ...(family === "annotation" ? {} : { sourceAssetId: source.assetId, assetId: destination.assetId })      
};
    });
    const run = (direction: "undo" | "redo") => f.history.run(direction, async () => { throw new Error(); }, undefined, undefined, undefined,
      inverse("annotation"), inverse("replacement"), inverse("removal"), inverse("attachment"));
    for (const direction of ["undo", "undo", "undo", "undo", "redo", "redo", "redo", "redo"] as const) await run(direction);
    expect(calls.map(c => c.family)).toEqual(["replacement", "annotation", "attachment", "removal", "removal", "attachment", "annotation", "replacement"]);
    expect(calls.map(c => c.latest)).toEqual([replace.operationId, ...ids.slice(0, 7)]);
    expect(calls.map(c => c.source)).toEqual([replace.operationId, save.operationId, attach.operationId, remove.operationId, remove.operationId, attach.operationId, save.operationId, replace.operationId]);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: replace.assetId, annotations: [], altText: f.after.altText });
  } finally { f.destroy(); }
});

test("attachment preserves native alt identity only when reviewed alt is unchanged", async () => {
  for (const changed of [false, true]) {
    const f = fixture(); try {
      f.apply({ assetId: null, annotations: [], altText: f.before.altText, decorative: false });
      f.actor.edit({ type: "step", id: f.stepId, field: "altText" }, "Own hidden description"); f.actor.stopCapturing();
      const attachment = f.attachment(2, "Own hidden description", { ...f.after, altText: changed ? "Reviewed image description" : "Own hidden description" });
      f.apply(attachment.history.after); f.history.confirmAttachment(attachment);
      await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined,
        async (entry) => { f.apply(entry.history!.before); return { ...entry, action: "undo", operationId: crypto.randomUUID(), sourceAssetId: entry.assetId, assetId: null }; });
      await f.history.run("undo", async () => { throw new Error(); });
      const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
      expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, altText: changed ? "Own hidden description" : f.before.altText });
      expect(Boolean(f.history.unavailable)).toBe(changed);
      if (changed) { expect(f.history.undo).toHaveLength(1); f.history.skip("undo"); expect(f.history.undo).toHaveLength(0); }
      else {        
await f.history.run("redo", async () => { throw new Error(); }); const redo = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        if (redo.kind !== "document") throw new Error(); expect(redo.sections[0]!.blocks[0]).toMatchObject({ assetId: null, altText: "Own hidden description" });      
}
    } finally { f.destroy(); }
  }
});

test("attachment keeps a prior native body binding and its own Undo/Redo on a screenshot-less Step", async () => {
  const f = fixture(); try {
    f.apply({ assetId: null, annotations: [], altText: f.before.altText, decorative: false });
    f.actor.manager.addTrackedOrigin(ySyncPluginKey);
    const fragment = getDocumentBody(f.doc, f.stepId), schema = getSchema(documentBodyExtensions());
    let state = EditorState.create({ schema, doc: yXmlFragmentToProseMirrorRootNode(fragment, schema), plugins: [ySyncPlugin(fragment)] });
    const view = {      
get state() { return state; }, hasFocus: () => false,
      dispatch(transaction: Parameters<EditorState["apply"]>[0]) { state = state.apply(transaction); }    
} as unknown as EditorView;
    const binding = ySyncPluginKey.getState(state).binding; binding.initView(view);
    state = state.apply(state.tr.insertText("Own retained body", 1)); binding._prosemirrorChanged(state.doc);
    f.actor.stopCapturing(); binding.destroy();
    const attach = f.attachment(2, f.before.altText); f.apply(attach.history.after); f.history.confirmAttachment(attach);
    await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry) => { f.apply(entry.history!.before); return { ...entry, action: "undo", operationId: crypto.randomUUID(), sourceAssetId: entry.assetId, assetId: null }; });
    await f.history.run("undo", async () => { throw new Error(); });
    let draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, body: { type: "doc", content: [{ type: "paragraph", content: [] }] } });
    await f.history.run("redo", async () => { throw new Error(); });
    draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Own retained body" }] }] } });
    expect(getDocumentBody(f.doc, f.stepId)).toBe(fragment);
  } finally { f.destroy(); }
});

test("attachment dedupe remains bounded and rejection retains the original action until explicit Skip", async () => {
  const f = fixture(); try {
    const first = f.attachment(1); f.history.confirmAttachment(first);
    for (let revision = 2; revision <= 101; revision++)f.history.confirmAttachment(f.attachment(revision));
    expect(f.history.undo).toHaveLength(100);
    f.history.confirmAttachment(first); f.history.confirmAttachment({ ...first, operationId: crypto.randomUUID(), revision: 102, history: null });
    expect(f.history.undo).toHaveLength(100);
    const top = f.history.undo.at(-1); if (top?.type !== "attachment") throw new Error();
    await expect(f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined,
      async (entry, _direction, latest) => {        
expect(latest).toBe(top.attachment.operationId); expect(entry.sourceOperationId).toBe(top.attachment.sourceOperationId);
        throw new Error("A peer changed this Step");      
})).rejects.toThrow("peer changed");
    expect(f.history.undo.at(-1)).toBe(top); expect(f.history.unavailable).toContain("skip");
    f.history.skip("undo"); expect(f.history.undo).toHaveLength(99);
  } finally { f.destroy(); }
});
