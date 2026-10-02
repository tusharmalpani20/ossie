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
  const after: DocumentReplacementState = { assetId: newAsset, annotations: [], altText: "Original description", decorative: false, crop: marked.crop };
  function apply(value: typeof before) {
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
  const redaction = (revision: number, beforeState = marked, afterState = after) => ({
    operationId: crypto.randomUUID(),
    stepId, sourceAssetId: beforeState.assetId, assetId: afterState.assetId, generation: 1, revision,
    createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64), history: { before: beforeState, after: afterState }
  });
  return {
    doc, actor, history, stepId, before, marked, after, apply, redaction,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); }
  };
}

test("mixed annotation and redaction Undo/Redo shares latest own screenshot guards and restores original state", async () => {
  const f = fixture();
  try {
    const { assetId: _asset, ...baseline } = f.before;
    const { assetId: _markedAsset, ...marked } = f.marked;
    const annotation = {
      operationId: crypto.randomUUID(), stepId: f.stepId, assetId: f.before.assetId,
      generation: 1, revision: 2, stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z",
      changed: true, history: { before: baseline, after: marked }
    };
    f.apply(f.marked); f.history.confirmAnnotation(annotation);
    const redaction = f.redaction(3);
    f.apply(f.after); f.history.confirmRedaction(redaction);
    const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
    const calls: { family: string; source: string; latest: string; direction: string }[] = [];
    const run = (direction: "undo" | "redo") => f.history.run(direction, async () => { throw new Error(); },
      undefined, undefined, undefined,
      async (entry, direction, latest) => {
        calls.push({ family: "annotation", source: entry.sourceOperationId, latest, direction });
        f.apply({ assetId: entry.assetId, ...(direction === "undo" ? entry.history!.before : entry.history!.after) });
        return { ...entry, operationId: ids[calls.length - 1]!, action: direction };
      },
      undefined, undefined, undefined,
      async (entry, direction, latest) => {
        calls.push({ family: "redaction", source: entry.sourceOperationId, latest, direction });
        const destination = direction === "undo" ? entry.history!.before : entry.history!.after;
        const source = direction === "undo" ? entry.history!.after : entry.history!.before;
        f.apply(destination);
        return {
          ...entry, operationId: ids[calls.length - 1]!, action: direction,
          sourceAssetId: source.assetId, assetId: destination.assetId
        };
      });
    await run("undo");
    let current = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (current.kind !== "document") throw new Error();
    const { decorative: _markedRole, ...savedMarked } = f.marked;
    expect(current.sections[0]!.blocks[0]).toMatchObject(savedMarked);
    await run("undo"); await run("redo"); await run("redo");
    expect(calls).toEqual([
      { family: "redaction", source: redaction.operationId, latest: redaction.operationId, direction: "undo" },
      { family: "annotation", source: annotation.operationId, latest: ids[0]!, direction: "undo" },
      { family: "annotation", source: annotation.operationId, latest: ids[1]!, direction: "redo" },
      { family: "redaction", source: redaction.operationId, latest: ids[2]!, direction: "redo" },
    ]);
    current = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (current.kind !== "document") throw new Error();
    const { decorative: _afterRole, ...savedAfter } = f.after;
    expect(current.sections[0]!.blocks[0]).toMatchObject(savedAfter);
    expect(current.sections[0]!.blocks[0]).toHaveProperty("crop", f.marked.crop);
  } finally { f.destroy(); }
});

test("two own redactions use the latest inverse receipt without changing original orientation", async () => {
  const f = fixture();
  try {
    const first = f.redaction(2);
    const third = { ...f.after, assetId: createId() };
    const second = f.redaction(3, f.after, third);
    f.apply(f.after); f.history.confirmRedaction(first);
    f.apply(third); f.history.confirmRedaction(second);
    const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
    const calls: { source: string; latest: string; asset: string }[] = [];
    const run = (direction: "undo" | "redo") => f.history.run(direction, async () => { throw new Error(); },
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, async (entry, direction, latest) => {
        const source = direction === "undo" ? entry.history!.after : entry.history!.before;
        const destination = direction === "undo" ? entry.history!.before : entry.history!.after;
        calls.push({ source: entry.sourceOperationId, latest, asset: source.assetId });
        f.apply(destination);
        return {
          ...entry, operationId: ids[calls.length - 1]!, action: direction,
          sourceAssetId: source.assetId, assetId: destination.assetId
        };
      });
    await run("undo"); await run("undo"); await run("redo"); await run("redo");
    expect(calls).toEqual([
      { source: second.operationId, latest: second.operationId, asset: third.assetId },
      { source: first.operationId, latest: ids[0]!, asset: f.after.assetId },
      { source: first.operationId, latest: ids[1]!, asset: f.marked.assetId },
      { source: second.operationId, latest: ids[2]!, asset: f.after.assetId },
    ]);
    f.history.confirmRedaction(first);
    expect(f.history.undo).toHaveLength(2);
  } finally { f.destroy(); }
});

test("same-alt redaction preserves native alt identity, while a rewritten inverse remains unavailable until Skip", async () => {
  for (const changed of [false, true]) {
    const f = fixture();
    try {
      f.actor.edit({ type: "step", id: f.stepId, field: "altText" }, "Own description");
      f.actor.stopCapturing();
      const before = { ...f.marked, altText: "Own description" };
      const after = { ...f.after, altText: changed ? "Reviewed description" : "Own description" };
      const receipt = f.redaction(2, before, after);
      f.apply(after); f.history.confirmRedaction(receipt);
      await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        async (entry) => {
          f.apply(entry.history!.before);
          return {
            ...entry, action: "undo", operationId: crypto.randomUUID(),
            sourceAssetId: after.assetId, assetId: before.assetId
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

test("redaction history preserves a preceding native body binding and its own Undo/Redo", async () => {
  const f = fixture();
  try {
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
    const receipt = f.redaction(2);
    f.apply(f.after); f.history.confirmRedaction(receipt);
    await f.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      async entry => {
        f.apply(entry.history!.before);
        return {
          ...entry, action: "undo", operationId: crypto.randomUUID(),
          sourceAssetId: f.after.assetId, assetId: f.marked.assetId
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

test("all five screenshot families share one chronological guard while preserving peer prose", async () => {
  const f = fixture();
  try {
    const nullState = { assetId: null, annotations: [] as [], altText: f.before.altText, decorative: false as const };
    const attached = { ...f.before, assetId: createId() };
    const marked = { ...f.marked, assetId: attached.assetId };
    const replaced = { ...attached, assetId: createId() };
    const redacted = { ...replaced, assetId: createId() };
    const metadata = (revision: number) => ({
      operationId: crypto.randomUUID(), stepId: f.stepId,
      generation: 1, revision, stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z"
    });
    const removal = { ...metadata(2), sourceAssetId: f.before.assetId, history: { before: f.before, after: nullState } };
    const attachment = { ...metadata(3), assetId: attached.assetId, history: { before: nullState, after: attached } };
    const { assetId: _attachedId, ...plainBaseline } = attached;
    const { assetId: _markedId, ...markedBaseline } = marked;
    const annotation = {
      ...metadata(4), assetId: attached.assetId, changed: true,
      history: { before: plainBaseline, after: markedBaseline }
    };
    const replacement = {
      ...metadata(5), sourceAssetId: attached.assetId, assetId: replaced.assetId,
      history: { before: marked, after: replaced }
    };
    const redaction = {
      ...metadata(6), sourceAssetId: replaced.assetId, assetId: redacted.assetId,
      history: { before: replaced, after: redacted }
    };
    function apply(value: typeof attached | typeof nullState) {
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(f.doc));
        const target = (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.stepId)!;
        target.set("assetId", value.assetId);
        const annotations = target.get("annotations") as Y.Array<unknown>;
        if (annotations.length) annotations.delete(0, annotations.length);
        if (value.annotations.length) annotations.insert(0, value.annotations);
        if ("crop" in value) target.set("crop", value.crop); else target.delete("crop");
        const vector = Y.encodeStateVector(f.doc);
        Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(copy, vector), {});
      } finally { copy.destroy(); }
    }
    apply(nullState); f.history.confirmRemoval(removal);
    apply(attached); f.history.confirmAttachment(attachment);
    apply(marked); f.history.confirmAnnotation(annotation);
    apply(replaced); f.history.confirmReplacement(replacement);
    apply(redacted); f.history.confirmRedaction(redaction);
    editDraftLabel(f.doc, { type: "draft", field: "summary" }, "Peer prose survives", {});
    const receipts = Array.from({ length: 10 }, () => crypto.randomUUID());
    const observed: { source: string; latest: string }[] = [];
    const inverse = async (entry: { sourceOperationId: string; history?: { before: typeof attached | typeof nullState; after: typeof attached | typeof nullState } | null },
      direction: "undo" | "redo", latest: string) => {
      observed.push({ source: entry.sourceOperationId, latest });
      apply(direction === "undo" ? entry.history!.before : entry.history!.after);
      return {
        ...entry, operationId: receipts[observed.length - 1]!, revision: 6 + observed.length, action: direction,
        sourceAssetId: (direction === "undo" ? entry.history!.after : entry.history!.before).assetId,
        assetId: (direction === "undo" ? entry.history!.before : entry.history!.after).assetId
      };
    };
    const run = (direction: "undo" | "redo") => f.history.run(direction, async () => { throw new Error(); },
      undefined, undefined, undefined,
      async (entry, direction, latest) => {
        observed.push({ source: entry.sourceOperationId, latest });
        apply({ assetId: entry.assetId, ...(direction === "undo" ? entry.history!.before : entry.history!.after) });
        return { ...entry, operationId: receipts[observed.length - 1]!, revision: 6 + observed.length, action: direction };
      },
      async (entry, direction, latest) => ({
        ...entry, ...await inverse(entry, direction, latest),
        sourceAssetId: (direction === "undo" ? entry.history!.after : entry.history!.before).assetId,
        assetId: (direction === "undo" ? entry.history!.before : entry.history!.after).assetId
      }),
      async (entry, direction, latest) => ({ ...entry, ...await inverse(entry, direction, latest) }),
      async (entry, direction, latest) => ({ ...entry, ...await inverse(entry, direction, latest) }),
      async (entry, direction, latest) => ({
        ...entry, ...await inverse(entry, direction, latest),
        sourceAssetId: (direction === "undo" ? entry.history!.after : entry.history!.before).assetId,
        assetId: (direction === "undo" ? entry.history!.before : entry.history!.after).assetId
      }));
    for (let i = 0; i < 5; i++) await run("undo");
    let draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toHaveProperty("assetId", f.before.assetId);
    for (let i = 0; i < 5; i++) await run("redo");
    expect(observed.map(call => call.source)).toEqual([
      redaction.operationId, replacement.operationId, annotation.operationId, attachment.operationId, removal.operationId,
      removal.operationId, attachment.operationId, annotation.operationId, replacement.operationId, redaction.operationId,
    ]);
    expect(observed.map(call => call.latest)).toEqual([redaction.operationId, ...receipts.slice(0, 9)]);
    draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    expect(draft.summary).toBe("Peer prose survives");
    if (draft.kind !== "document" || draft.sections[0]!.blocks[0]!.type !== "step") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toHaveProperty("assetId", redacted.assetId);
  } finally { f.destroy(); }
});
