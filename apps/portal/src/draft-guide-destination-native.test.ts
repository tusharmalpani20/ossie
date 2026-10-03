import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  editDraftGuidePoint,
  type DemoDraft,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Continue",
        altText: "Workspace",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const guideId = draft().chapters[0]!.screens[0]!.overlays[0]!.id;
  const guide = (
    doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
  ).get(guideId)!;
  const destination = guide.get("destination") as Y.Map<unknown>;
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  return {
    doc,
    draft,
    guideId,
    guide,
    destination,
    actor,
    history,
    close() {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
test("native Undo refuses an equal-valued destination key ownership rewrite", async () => {
  const f = fixture();
  try {
    f.doc.transact(() => f.destination.set("type", "finish"), f.actor.origin);
    f.actor.stopCapturing();
    const item = f.destination._map.get("type")!.id;
    await f.history.run("undo", async () => {
      throw Error("Unexpected move");
    });
    expect(f.history.unavailable).toContain("remains");
    expect(f.destination._map.get("type")!.id).toEqual(item);
    expect(f.history.undo).toHaveLength(1);
  } finally {
    f.close();
  }
});
test("native point Undo preserves a later serialized destination and peer label", async () => {
  const f = fixture();
  try {
    editDraftGuidePoint(f.doc, f.guideId, { x: 0.6, y: 0.75 }, f.actor.origin);
    f.actor.stopCapturing();
    f.doc.transact(() => {
      f.destination.set("type", "next");
      (f.guide.get("title") as Y.Text).insert(0, "Peer ");
    }, {});
    await f.history.run("undo", async () => {
      throw Error("Unexpected move");
    });
    expect(f.history.unavailable).toBe("");
    expect((f.guide.get("point") as Y.Map<number>).get("x")).toBe(0.25);
    expect(f.destination.get("type")).toBe("next");
    expect((f.guide.get("title") as Y.Text).toString()).toBe("Peer Continue");
  } finally {
    f.close();
  }
});
