import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo, buildBlankDraft, createDocumentGif, createId,
  decodeDraft, editDraftLabel, removeDocumentGif,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

const nativeOnly = async () => { throw new Error("Unexpected semantic action"); };
const changes = ["asset", "alt", "id-container", "asset-container", "alt-container", "decorative-add", "decorative-remove", "decorative-value", "map"] as const;
type Change = typeof changes[number];

function setup(hidden: boolean, change: Change) {
  const doc = new Y.Doc({ gc: false });
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Document expected");
  const id = createId(), input = {
    assetId: createId(), altText: "Original motion description",
    ...(["decorative-remove", "decorative-value"].includes(change) ? { decorative: true as const } : {}),
  };
  const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
  createDocumentGif(doc, id, input, placement, {});
  if (hidden) removeDocumentGif(doc, id, placement, {});
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const actor = new ActorDraftUndo(doc);
  return { doc, actor, blocks, id };
}

function tamper(room: ReturnType<typeof setup>, change: Change) {
  const { doc, actor, blocks, id } = room;
  doc.transact(() => {
    const block = blocks.get(id)!;
    if (change === "id-container") block.set("id", new Y.Text(id));
    else if (change === "asset-container") block.set("assetId", new Y.Text(String(block.get("assetId"))));
    else if (change === "alt-container") block.set("altText", new Y.Text(String(block.get("altText"))));
    else if (change === "asset") block.set("assetId", createId());
    else if (change === "alt") block.set("altText", "Different motion description");
    else if (change === "decorative-add") block.set("decorative", true);
    else if (change === "decorative-remove") block.delete("decorative");
    else if (change === "decorative-value") block.set("decorative", false);
    else blocks.set(id, new Y.Map([...block])); // Same JSON, different integrated map.
  }, actor.origin);
  actor.stopCapturing();
}

function mergeForeignSummary(doc: Y.Doc) {
  const peer = new Y.Doc();
  try {
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const vector = Y.encodeStateVector(doc);
    editDraftLabel(peer, { type: "draft", field: "summary" }, "Foreign explanation survives", {});
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer, vector), {});
  } finally { peer.destroy(); }
}

for (const hidden of [false, true]) for (const direction of ["undo", "redo"] as const) {
  test.each([...changes])(`${hidden ? "hidden" : "active"} GIF native ${direction} refuses %s and preserves the full foreign snapshot`, async change => {
    const room = setup(hidden, change), { doc, actor, blocks, id } = room;
    let history: DraftSessionHistory | undefined;
    try {
      if (direction === "undo") {
        history = new DraftSessionHistory(actor, () => {});
        actor.edit({ type: "draft", field: "title" }, "Own title before unavailable action");
        actor.stopCapturing();
        tamper(room, change);
      } else {
        // Prepare a real Yjs Redo group before handing it to the chronological
        // controller. This exercises Redo's public policy, not a fabricated item.
        tamper(room, change);
        expect(actor.undo()).not.toBeNull();
        const item = actor.manager.redoStack.at(-1);
        if (!item) throw new Error("Native Redo expected");
        history = new DraftSessionHistory(actor, () => {});
        history.redo.push({ type: "native", item });
      }
      mergeForeignSummary(doc);
      const bytes = Y.encodeStateAsUpdate(doc), map = blocks.get(id), payload = map!.toJSON(), assetId = map!.get("assetId");
      const pending = history[direction].length;
      await history.run(direction, nativeOnly);
      expect(history.unavailable).toContain("remains in your history");
      expect(history[direction]).toHaveLength(pending);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
      expect(blocks.get(id)).toBe(map);
      expect(blocks.get(id)!.toJSON()).toEqual(payload);
      expect((doc.getMap("draft").get("summary") as Y.Text).toString()).toBe("Foreign explanation survives");
      history.skip(direction);
      expect(history[direction]).toHaveLength(pending - 1);

      // A deliberately invalid local container or flag needs authoritative correction before
      // any ordinary native action can materialize; correction isn't actor history.
      if (direction === "undo" && change === "id-container") {
        doc.transact(() => blocks.get(id)!.set("id", id), {});
      }
      if (direction === "undo" && change === "alt-container") {
        doc.transact(() => blocks.get(id)!.set("altText", "Original motion description"), {});
      }
      if (direction === "undo" && change === "asset-container") {
        doc.transact(() => blocks.get(id)!.set("assetId", (assetId as Y.Text).toString()), {});
      }
      if (direction === "undo" && change === "decorative-value") {
        doc.transact(() => blocks.get(id)!.set("decorative", true), {});
      }
      if (direction === "undo") {
        await history.run("undo", nativeOnly);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
        await history.run("redo", nativeOnly);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Own title before unavailable action");
      } else {
        actor.edit({ type: "draft", field: "title" }, "Later ordinary title");
        actor.stopCapturing();
        await history.run("undo", nativeOnly);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
        await history.run("redo", nativeOnly);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Later ordinary title");
      }
      expect(history.unavailable).toBe("");
      expect((doc.getMap("draft").get("summary") as Y.Text).toString()).toBe("Foreign explanation survives");
      expect(blocks.get(id)).toBe(map);
    } finally { history?.destroy(); actor.destroy(); doc.destroy(); }
  });
}
