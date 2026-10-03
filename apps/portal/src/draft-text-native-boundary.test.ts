import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, createDocumentText, removeDocumentText, insertDocumentText, decodeDraft, createId, getDocumentBody, materializeDraftBody } from "@ossie/shared";
import { nativeTextBoundary } from "./draft-native-structure-boundary";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const id = createId(), placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentText(doc, id, placement, {});
  const body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText();
  paragraph.insert(0, [text]);
  text.insert(0, "Retained prose");
  return { doc, id, placement, body, text };
}

test("equal-value native Undo cannot rewrite surviving hidden Text ownership", () => {
  const f = fixture(), origin = {}, undo = new Y.UndoManager(f.body, { trackedOrigins: new Set([origin]) });
  try {
    f.doc.transact(() => { f.text.delete(0, f.text.length); f.text.insert(0, "Retained prose"); }, origin);
    undo.stopCapturing();
    removeDocumentText(f.doc, f.id, f.placement, {});
    const before = nativeTextBoundary(f.doc), canonical = materializeDraftBody(f.body);
    expect(undo.undo()).not.toBeNull();
    expect(materializeDraftBody(f.body)).toEqual(canonical);
    expect(nativeTextBoundary(f.doc)).not.toEqual(before);
    expect((f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.id)!.get("body")).toBe(f.body);
  } finally { undo.destroy(); f.doc.destroy(); }
});

test("managed Text map and body replacements retain distinct native identities", () => {
  for (const replacement of ["map", "body"] as const) {
    const f = fixture();
    try {
      const canonical = materializeDraftBody(f.body), before = nativeTextBoundary(f.doc), blocks = f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
      const fragment = new Y.XmlFragment(), paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
      fragment.insert(0, [paragraph]); paragraph.insert(0, [text]); text.insert(0, "Retained prose");
      if (replacement === "body") blocks.get(f.id)!.set("body", fragment);
      else blocks.set(f.id, new Y.Map<unknown>([["id", f.id], ["type", "text"], ["body", fragment], ["deleted", false]]));
      expect(materializeDraftBody(getDocumentBody(f.doc, f.id))).toEqual(canonical);
      expect(nativeTextBoundary(f.doc)).not.toEqual(before);
    } finally { f.doc.destroy(); }
  }
});

test("temporary hidden Text insert/delete splits do not invent surviving ownership changes", () => {
  const f = fixture();
  try {
    removeDocumentText(f.doc, f.id, f.placement, {});
    const before = nativeTextBoundary(f.doc);
    f.doc.transact(() => { f.text.insert(4, "temporary"); f.text.delete(4, 9); }, {});
    expect(nativeTextBoundary(f.doc)).toEqual(before);
  } finally { f.doc.destroy(); }
});

test("oversized active Text remains native Undo-correctable without weakening hidden ownership", () => {
  const f = fixture(), origin = {}, undo = new Y.UndoManager(f.body, { trackedOrigins: new Set([origin]) });
  try {
    const before = nativeTextBoundary(f.doc);
    f.doc.transact(() => f.text.insert(f.text.length, "x".repeat(100001)), origin);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
    expect(nativeTextBoundary(f.doc)).toEqual(before);
    expect(undo.undo()).not.toBeNull();
    expect(nativeTextBoundary(f.doc)).toEqual(before);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).title).toBe("Guide");
  } finally { undo.destroy(); f.doc.destroy(); }
});

test("legacy unmanaged native Text insertion remains removable and redoable", () => {
  const f = fixture(), origin = {}, undo = new Y.UndoManager(f.doc.getMap("draft"), { trackedOrigins: new Set([origin]) });
  try {
    const id = insertDocumentText(f.doc, { sectionId: f.placement.sectionId, beforeBlockId: null }, origin);
    expect(nativeTextBoundary(f.doc).find(r => r.id === id)).toMatchObject({ managed: false, deleted: false });
    expect(undo.undo()).not.toBeNull();
    expect(nativeTextBoundary(f.doc).some(r => r.id === id)).toBe(false);
    expect(undo.redo()).not.toBeNull();
    expect(nativeTextBoundary(f.doc).find(r => r.id === id)).toMatchObject({ managed: false, deleted: false });
  } finally { undo.destroy(); f.doc.destroy(); }
});
