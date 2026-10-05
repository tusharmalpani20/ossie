import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createDocumentStep, createId, decodeDraft } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Workflow", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  const id = createId();
  createDocumentStep(doc, id, "Read the page", { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!;
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  return { doc, id, block, actor, history };
}

test("session chronology applies and clears Step sources one action at a time", async () => {
  const f = fixture();
  try {
    f.actor.edit({ type: "draft", field: "title" }, "Updated workflow");
    f.actor.editStepSource(f.id, "https://example.test/guide");
    f.actor.editStepSource(f.id, null);
    expect(f.history.undo).toHaveLength(3);
    const unexpected = async () => { throw new Error("Unexpected semantic operation"); };
    await f.history.run("undo", unexpected);
    expect(f.block.get("sourceUrl")).toBe("https://example.test/guide");
    expect(f.history.unavailable).toBe("");
    await f.history.run("undo", unexpected);
    expect(f.block.get("sourceUrl")).toBeNull();
    expect(f.doc.getMap("draft").get("title")!.toString()).toBe("Updated workflow");
    await f.history.run("redo", unexpected);
    expect(f.block.get("sourceUrl")).toBe("https://example.test/guide");
    await f.history.run("redo", unexpected);
    expect(f.block.get("sourceUrl")).toBeNull();
    expect(f.history.undo).toHaveLength(3);
  } finally { f.history.destroy(); f.actor.destroy(); f.doc.destroy(); }
});

test("superseded source Undo remains unavailable without crossing an earlier title action", async () => {
  for (const equal of [false, true]) {
    const f = fixture(), peer = new Y.Doc();
    try {
      f.actor.edit({ type: "draft", field: "title" }, "Updated workflow");
      f.actor.editStepSource(f.id, "https://example.test/guide");
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
      const block = (peer.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.id)!;
      const value = equal ? "https://example.test/guide" : "https://example.test/peer";
      block.set("sourceUrl", value);
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
      const before = Y.encodeStateAsUpdate(f.doc);
      await f.history.run("undo", async () => { throw new Error("Unexpected semantic operation"); });
      expect(f.history.unavailable).toContain("cannot be applied");
      expect(f.history.undo).toHaveLength(2);
      expect(f.history.redo).toHaveLength(0);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      expect(f.block.get("sourceUrl")).toBe(value);
      expect(f.doc.getMap("draft").get("title")!.toString()).toBe("Updated workflow");
    } finally { peer.destroy(); f.history.destroy(); f.actor.destroy(); f.doc.destroy(); }
  }
});
