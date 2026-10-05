import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, buildCaptureDraft, decodeDraft, DRAFT_MAX_STATE_BYTES } from "./draft";
import { ActorDraftUndo } from "./draft-editing";
import { editDocumentStepSource } from "./document-step-source";
import { createDocumentStep } from "./document-step-lifecycle";

function fixture() {
  const state = buildCaptureDraft("document", "Workflow", "", [{
    assetId: "01K6DECKBR89TE8WT9PS38EVKN", width: 800, height: 600,
    instruction: "Click button", altText: "Button", sourceUrl: null, click: { x: .5, y: .5 },
  }]).state;
  const doc = new Y.Doc(); Y.applyUpdate(doc, state);
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const id = [...blocks.keys()][0]!;
  return { doc, state, id, block: blocks.get(id)! };
}

test("source Apply and Clear preserve literal URLs and existing native Step payloads", () => {
  const { doc, id, block } = fixture();
  try {
    const before = decodeDraft(Y.encodeStateAsUpdate(doc));
    const containers = ["title", "body", "altText", "annotations"].map(key => block.get(key));
    const source = "https://example.test/Steps/%41";
    expect(editDocumentStepSource(doc, id, source, {})).toBe(true);
    expect(block.get("sourceUrl")).toBe(source);
    const unchanged = Y.encodeStateAsUpdate(doc);
    expect(editDocumentStepSource(doc, id, source, {})).toBe(false);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(unchanged);
    expect(editDocumentStepSource(doc, id, null, {})).toBe(true);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(before);
    ["title", "body", "altText", "annotations"].forEach((key, index) => expect(block.get(key)).toBe(containers[index]));
  } finally { doc.destroy(); }
});

test("invalid source proposals and hidden or missing Steps reject without mutation", () => {
  const { doc, id, block } = fixture();
  try {
    for (const value of ["", "file:///private", "javascript:alert(1)", "https://u:p@example.test/", "https://example.test/?secret=1", "https://example.test/#secret", "https://example.test/" + "x".repeat(2048), "https://example.test/\0"]) {
      const before = Y.encodeStateAsUpdate(doc);
      expect(() => editDocumentStepSource(doc, id, value, {})).toThrow();
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    expect(() => editDocumentStepSource(doc, id, null, null as never)).toThrow();
    expect(() => editDocumentStepSource(doc, "01K6DECKBR89TE8WT9PS38EVKQ", null, {})).toThrow();
    const sections = doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>;
    const section = [...sections.values()][0]!;
    doc.transact(() => { block.set("deleted", true); (section.get("blockOrder") as Y.Array<string>).delete(0); });
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => editDocumentStepSource(doc, id, "https://example.test/", {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});

test("atomic source edits have independent actor Undo groups and preserve a later peer overwrite", () => {
  const { doc, state, id, block } = fixture();
  const peer = new Y.Doc(); Y.applyUpdate(peer, state);
  const actor = new ActorDraftUndo(doc);
  try {
    actor.edit({ type: "draft", field: "title" }, "Updated workflow");
    actor.editStepSource(id, "https://example.test/one");
    actor.editStepSource(id, "https://example.test/two");
    expect(actor.manager.undoStack).toHaveLength(3);
    actor.undo(); expect(block.get("sourceUrl")).toBe("https://example.test/one");
    actor.redo(); expect(block.get("sourceUrl")).toBe("https://example.test/two");
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc), {});
    editDocumentStepSource(peer, id, "https://example.test/peer", {});
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    actor.undo();
    expect(block.get("sourceUrl")).toBe("https://example.test/peer");
    expect(doc.getMap("draft").get("title")!.toString()).toBe("Workflow");
    actor.redo();
    expect(block.get("sourceUrl")).toBe("https://example.test/peer");
    expect(doc.getMap("draft").get("title")!.toString()).toBe("Updated workflow");
  } finally { actor.destroy(); peer.destroy(); doc.destroy(); }
});

test("source editing supports managed screenshotless Steps but rejects Demo Drafts", () => {
  const doc = new Y.Doc(), demo = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Workflow", "").state);
  Y.applyUpdate(demo, buildBlankDraft("demo", "Demo", "").state);
  const id = "01K6DECKBR89TE8WT9PS38EVKQ";
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error("Expected Document fixture");
    createDocumentStep(doc, id, "Read the page", { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    expect(editDocumentStepSource(doc, id, "http://example.test/page", {})).toBe(true);
    const updated = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (updated.kind !== "document") throw new Error("Expected Document fixture");
    expect(updated.sections[0]!.blocks[0]).toMatchObject({ type: "step", assetId: null, sourceUrl: "http://example.test/page", annotations: [] });
    const before = Y.encodeStateAsUpdate(demo);
    expect(() => editDocumentStepSource(demo, id, null, {})).toThrow();
    expect(Y.encodeStateAsUpdate(demo)).toEqual(before);
  } finally { doc.destroy(); demo.destroy(); }
});

test("source preflight retains native tombstones and rejects byte overflow before mutation", () => {
  const { doc, id } = fixture();
  doc.gc = false;
  try {
    const title = doc.getMap("draft").get("title") as Y.Text;
    const retained = "x".repeat(DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(doc).byteLength - 128);
    title.insert(0, retained);
    title.delete(0, retained.length);
    const before = Y.encodeStateAsUpdate(doc);
    expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
    expect(decodeDraft(before).title).toBe("Workflow");
    expect(() => editDocumentStepSource(doc, id, "https://example.test/" + "x".repeat(1024), {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});

test("unchanged sources create no Undo action and Clear restores the exact prior URL", () => {
  const { doc, id, block } = fixture(), actor = new ActorDraftUndo(doc);
  try {
    expect(actor.editStepSource(id, null)).toBe(false);
    expect(actor.manager.undoStack).toHaveLength(0);
    actor.editStepSource(id, "https://example.test/original");
    expect(actor.editStepSource(id, "https://example.test/original")).toBe(false);
    expect(actor.manager.undoStack).toHaveLength(1);
    actor.editStepSource(id, null);
    expect(block.get("sourceUrl")).toBeNull();
    actor.undo(); expect(block.get("sourceUrl")).toBe("https://example.test/original");
    actor.redo(); expect(block.get("sourceUrl")).toBeNull();
  } finally { actor.destroy(); doc.destroy(); }
});
