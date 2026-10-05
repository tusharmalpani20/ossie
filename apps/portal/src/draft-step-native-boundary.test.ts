import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, createDocumentStep, createId, decodeDraft, removeDocumentStep, ActorDraftUndo } from "@ossie/shared";
import { nativeStepBoundary } from "./draft-native-structure-boundary";
import { DraftSessionHistory } from "./draft-session-history";
function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document") throw new Error();
  const id = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentStep(doc, id, "Retained title", placement, {});
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!;
  const body = block.get("body") as Y.XmlFragment, text = new Y.XmlText(); (body.get(0) as Y.XmlElement).insert(0, [text]); text.insert(0, "Retained body");
  (block.get("altText") as Y.Text).insert(0, "Retained hidden alt");
  return { doc, id, placement, block, body, text };
}
test("native Step Undo refuses equal-valued hidden title, alt and XML ownership rewrites", async () => {
  for (const field of ["title", "altText", "body"] as const) {
    const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
    try {
      const text = field === "body" ? f.text : f.block.get(field) as Y.Text, value = text.toString();
      f.doc.transact(() => { text.delete(0, text.length); text.insert(0, value); }, actor.origin); actor.stopCapturing();
      removeDocumentStep(f.doc, f.id, f.placement, {});
      const before = Y.encodeStateAsUpdate(f.doc);
      await history.run("undo", async () => { throw new Error("Unexpected semantic move"); });
      expect(history.unavailable).toContain("cannot be applied"); expect(history.undo).toHaveLength(1); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
  }
});
test("managed active Step freezes every retained container identity", () => {
  for (const field of ["title", "altText", "body", "annotations"] as const) {
    const f = fixture();
    try {
      const before = nativeStepBoundary(f.doc);
      const replacement = field === "body" ? new Y.XmlFragment() : field === "annotations" ? new Y.Array() : new Y.Text();
      f.block.set(field, replacement);
      expect(nativeStepBoundary(f.doc)).not.toEqual(before);
    } finally { f.doc.destroy(); }
  }
});
test("temporary hidden Step character splits retain the same ownership boundary", () => {
  const f = fixture();
  try {
    removeDocumentStep(f.doc, f.id, f.placement, {});
    const before = nativeStepBoundary(f.doc);
    f.doc.transact(() => { f.text.insert(3, "temp"); f.text.delete(3, 4); }, {});
    expect(nativeStepBoundary(f.doc)).toEqual(before);
  } finally { f.doc.destroy(); }
});


test("equal-value hidden Step annotation reinsertion cannot enter native history", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
  try {
    f.block.set("assetId", createId());
    const annotations = f.block.get("annotations") as Y.Array<unknown>, mark = { id: createId(), type: "highlight", x: 0.1, y: 0.1, width: 0.2, height: 0.2, label: "Retained mark" };
    annotations.insert(0, [mark]);
    f.doc.transact(() => { annotations.delete(0, 1); annotations.insert(0, [{ ...mark }]); }, actor.origin); actor.stopCapturing();
    removeDocumentStep(f.doc, f.id, f.placement, {});
    const before = Y.encodeStateAsUpdate(f.doc);
    await history.run("undo", async () => { throw new Error("Unexpected move"); });
    expect(history.unavailable).toContain("cannot be applied"); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});

test("equal-value source ownership cannot be undone inside a retained hidden Step", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
  try {
    f.doc.transact(() => f.block.set("sourceUrl", null), actor.origin);
    actor.stopCapturing();
    removeDocumentStep(f.doc, f.id, f.placement, {});
    const before = Y.encodeStateAsUpdate(f.doc);
    await history.run("undo", async () => { throw new Error("Unexpected semantic move"); });
    expect(history.unavailable).toContain("cannot be applied");
    expect(history.undo).toHaveLength(1);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});
