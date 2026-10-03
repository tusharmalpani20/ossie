import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, createDocumentSection, removeDocumentSection, createId, decodeDraft, ActorDraftUndo } from "@ossie/shared";
import { nativeSectionBoundary } from "./draft-native-structure-boundary";
import { DraftSessionHistory } from "./draft-session-history";
function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document") throw new Error();
  const id = createId(), placement = { previousSectionId: draft.sections[0]!.id, nextSectionId: null };
  createDocumentSection(doc, id, "Retained Section", placement, {});
  const section = (doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(id)!;
  return { doc, id, placement, section, title: section.get("title") as Y.Text, order: section.get("blockOrder") as Y.Array<string> };
}
test("native Section Undo refuses equal-value hidden title ownership rewriting", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
  try {
    f.doc.transact(() => { const value = f.title.toString(); f.title.delete(0, f.title.length); f.title.insert(0, value); }, actor.origin); actor.stopCapturing();
    removeDocumentSection(f.doc, f.id, f.placement, {});
    const before = Y.encodeStateAsUpdate(f.doc);
    await history.run("undo", async () => { throw new Error("Unexpected move"); });
    expect(history.unavailable).toContain("cannot be applied"); expect(history.undo).toHaveLength(1); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});
test("managed Section native boundary freezes map/title/order identities", () => {
  for (const field of ["title", "blockOrder", "map"] as const) {
    const f = fixture();
    try {
      const before = nativeSectionBoundary(f.doc);
      if (field === "title") { const replacement = new Y.Text(); replacement.insert(0, f.title.toString()); f.section.set(field, replacement); }
      else if (field === "blockOrder") f.section.set(field, new Y.Array<string>());
      else { const title = new Y.Text(); title.insert(0, f.title.toString()); (f.doc.getMap("draft").get("sections") as Y.Map<unknown>).set(f.id, new Y.Map<unknown>([["id", f.id], ["title", title], ["blockOrder", new Y.Array<string>()], ["deleted", false]])); }
      expect(nativeSectionBoundary(f.doc)).not.toEqual(before);
    } finally { f.doc.destroy(); }
  }
});
test("hidden Section native boundary retains exact order and surviving item ownership", () => {
  const f = fixture();
  try {
    // Boundary extraction is deliberately independent of materialization: actual
    // retained populated Section validity is exercised by shared/server tests.
    f.section.set("deleted", true); const child = createId(); (f.doc.getMap("draft").get("blocks") as Y.Map<unknown>).set(child, new Y.Map<unknown>([["id", child], ["type", "divider"], ["deleted", true]])); f.order.insert(0, [child]);
    const before = nativeSectionBoundary(f.doc), id = f.order.get(0)!;
    f.order.delete(0, 1); f.order.insert(0, [id]);
    expect(nativeSectionBoundary(f.doc)).not.toEqual(before);
  } finally { f.doc.destroy(); }
});
test("harmless hidden Section character splits preserve native ownership boundary", () => {
  const f = fixture();
  try { removeDocumentSection(f.doc, f.id, f.placement, {}); const before = nativeSectionBoundary(f.doc); f.title.insert(3, "temp"); f.title.delete(3, 4); expect(nativeSectionBoundary(f.doc)).toEqual(before); }
  finally { f.doc.destroy(); }
});

test("native child prose Undo remains blocked while its parent Section owns the hidden unit", async () => {
  const { createDocumentStep, createDocumentCallout } = await import("@ossie/shared");
  for (const type of ["step", "tip"] as const) {
    const f = fixture(), blockId = createId(), placement = { sectionId: f.id, previousBlockId: null, nextBlockId: null };
    if (type === "step") createDocumentStep(f.doc, blockId, "Instruction", placement, {});
    else createDocumentCallout(f.doc, blockId, type, placement, {});
    const block = (f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(blockId)!, body = block.get("body") as Y.XmlFragment;
    const text = new Y.XmlText(); (body.get(0) as Y.XmlElement).insert(0, [text]); text.insert(0, "Retained child body");
    const actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {});
    try {
      f.doc.transact(() => { const value = text.toString(); text.delete(0, text.length); text.insert(0, value); }, actor.origin); actor.stopCapturing();
      removeDocumentSection(f.doc, f.id, f.placement, {});
      const before = Y.encodeStateAsUpdate(f.doc);
      await history.run("undo", async () => { throw new Error("Unexpected move"); });
      expect(history.unavailable).toContain("cannot be applied"); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); expect(block.get("deleted")).toBe(true); expect(f.order.toArray()).toEqual([blockId]);
    } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
  }
});
