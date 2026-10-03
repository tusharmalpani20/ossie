import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  deleteDemoScreen,
  demoScreenPlacement,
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
        instruction: "Choose workspace",
        altText: "Workspace",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft().chapters[0]!.screens[0]!,
    guide = screen.overlays[0]!;
  const map = (
      doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
    ).get(guide.id)!,
    point = map.get("point") as Y.Map<number>,
    actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  return {
    doc,
    draft,
    screen,
    guide,
    map,
    point,
    actor,
    history,
    close() {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
test("Native point Undo/Redo changes own coordinate while preserving a peer coordinate and labels", async () => {
  const f = fixture(),
    peer = new Y.Doc(),
    container = f.point;
  try {
    editDraftGuidePoint(f.doc, f.guide.id, { x: 0.7, y: 0.4 }, f.actor.origin);
    f.actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const guide = (
        peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.guide.id)!,
      point = guide.get("point") as Y.Map<number>;
    peer.transact(() => {
      point.set("y", 0.9);
      (guide.get("title") as Y.Text).insert(0, "Peer ");
    }, {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    await f.history.run("undo", async () => {
      throw Error("Unexpected move");
    });
    expect(f.point.toJSON()).toEqual({ x: 0.25, y: 0.9 });
    expect(f.history.unavailable).toBe("");
    await f.history.run("redo", async () => {
      throw Error("Unexpected move");
    });
    expect(f.point.toJSON()).toEqual({ x: 0.7, y: 0.9 });
    expect((f.map.get("title") as Y.Text).toString()).toBe(
      `Peer ${f.guide.title}`,
    );
    expect(f.map.get("point")).toBe(container);
  } finally {
    peer.destroy();
    f.close();
  }
});
test("Hidden Guide equal-value x-key ownership rewrite cannot be undone despite identical canonical point", async () => {
  const f = fixture();
  try {
    deleteDemoScreen(
      f.doc,
      f.screen.id,
      demoScreenPlacement(f.draft(), f.screen.id),
      {},
    );
    f.doc.transact(() => f.point.set("x", 0.25), f.actor.origin);
    f.actor.stopCapturing();
    const before = Y.encodeStateAsUpdate(f.doc),
      item = f.point._map.get("x")!.id;
    await f.history.run("undo", async () => {
      throw Error("Unexpected move");
    });
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(f.point._map.get("x")!.id).toEqual(item);
    expect(f.history.unavailable).toContain("remains");
    expect(f.history.undo).toHaveLength(1);
    f.history.skip("undo");
    expect(f.history.undo).toHaveLength(0);
  } finally {
    f.close();
  }
});
