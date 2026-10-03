import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createDocumentSection, createId, decodeDraft, removeDocumentSection, restoreDocumentSection, type DocumentDraft } from "@ossie/shared";
import { DraftSessionHistory, type ModernSectionHistory } from "./draft-session-history";
function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "Peer summary").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, id = createId(), placement = { previousSectionId: draft.sections[0]!.id, nextSectionId: null };
  createDocumentSection(doc, id, "Reviewed Section", placement, {});
  const map = (doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(id)!;
  return { doc, id, placement, map, title: map.get("title") as Y.Text, order: map.get("blockOrder") };
}
test("modern Section deletion keeps original source/orientation across native chronology and repeated inverses", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {}), source = crypto.randomUUID();
  const original: ModernSectionHistory = { operationId: source, action: "delete", sectionId: f.id, placement: f.placement, sectionDigest: "a".repeat(64), sourceOperationId: source, generation: 1, revision: 4 };
  let revision = 4, latest = source;
  const inverse = async (entry: typeof original, direction: "undo" | "redo", expected: string) => {
    expect(entry.action).toBe("delete"); expect(entry.sourceOperationId).toBe(source); expect(expected).toBe(latest);
    const action = direction === "undo" ? "restore" : "remove";
    if (action === "restore") restoreDocumentSection(f.doc, f.id, f.placement, {});
    else removeDocumentSection(f.doc, f.id, f.placement, {});
    latest = crypto.randomUUID(); return { ...entry, action, operationId: latest, revision: ++revision } as ModernSectionHistory;
  };
  const run = (direction: "undo" | "redo") => history.run(direction, async () => { throw new Error("Unexpected block move"); }, undefined, undefined, inverse as any);
  try {
    f.doc.transact(() => f.title.insert(f.title.length, " own title"), actor.origin); actor.stopCapturing();
    removeDocumentSection(f.doc, f.id, f.placement, {}); history.confirmSectionLifecycle(original);
    await run("undo"); await run("undo"); expect(f.title.toString()).toBe("Reviewed Section");
    await run("redo"); await run("redo"); expect((decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DocumentDraft).sections).toHaveLength(1);
    await run("undo"); expect(f.title.toString()).toBe("Reviewed Section own title");
    expect((f.doc.getMap("draft").get("sections") as Y.Map<unknown>).get(f.id)).toBe(f.map); expect(f.map.get("title")).toBe(f.title); expect(f.map.get("blockOrder")).toBe(f.order); expect((f.doc.getMap("draft").get("summary") as Y.Text).toString()).toBe("Peer summary");
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});
test("modern Section original history snapshot is copied and a failed inverse remains until Skip", async () => {
  const f = fixture(), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => {}), source = crypto.randomUUID();
  const original: ModernSectionHistory = { operationId: source, action: "delete", sectionId: f.id, placement: f.placement, sectionDigest: "a".repeat(64), sourceOperationId: source, generation: 1, revision: 4 };
  try {
    history.confirmSectionLifecycle(original); original.placement.previousSectionId = null;
    await expect(history.run("undo", async () => { throw new Error(); }, undefined, undefined, async entry => { expect(entry.placement.previousSectionId).not.toBeNull(); throw new Error("Peer unit changed"); })).rejects.toThrow("Peer unit changed");
    expect(history.unavailable).toContain("Peer unit changed"); expect(history.undo).toHaveLength(1); history.skip("undo"); expect(history.undo).toHaveLength(0);
  } finally { history.destroy(); actor.destroy(); f.doc.destroy(); }
});
