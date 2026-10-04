import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  deleteDemoScreen,
  demoScreenPlacement,
  type DemoDraft,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftGuidePointActions } from "./draft-guide-point-actions";
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    buildCaptureDraft("demo", "Demo", "", [
      {
        assetId: createId(),
        width: 800,
        height: 600,
        instruction: "Choose",
        altText: "Image",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft().chapters[0]!.screens[0]!,
    id = screen.overlays[0]!.id,
    point = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>)
      .get(id)!
      .get("point") as Y.Map<number>;
  const undo = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(undo, () => {}),
    room = {
      doc,
      undo,
      history,
      denied: false,
      stale: false,
      content: { generation: 1 },
      demoScreens: {
        view: { pending: false, unknown: false, conflict: false, error: "" },
      },
    },
    actions = createDraftGuidePointActions(() => room);
  return {
    doc,
    draft,
    screen,
    id,
    point,
    room,
    actions,
    close() {
      history.destroy();
      undo.destroy();
      doc.destroy();
    },
  };
}
test('a removed crop ownership round trip requires fresh point review without changing legacy content', () => {
  const f = fixture(), peer = new Y.Doc();
  try {
    const review = f.actions.getGuidePointReview(f.id)!;
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const screen = (peer.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
    peer.transact(() => {
      screen.set('crop', { x: .1, y: .1, width: .8, height: .8 });
      screen.delete('crop');
    }, {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    expect(f.draft().chapters[0]!.screens[0]).toEqual(f.screen);
    expect(() => f.actions.applyGuidePoint(f.id, review, { x: .5, y: .5 })).toThrow('changed');
    expect(f.point.toJSON()).toEqual({ x: .25, y: .75 });
    expect(f.room.history.undo).toHaveLength(0);
    expect(f.actions.applyGuidePoint(f.id, f.actions.getGuidePointReview(f.id)!, { x: .5, y: .5 })).toBe(true);
  } finally { peer.destroy(); f.close(); }
});
test.each(['assetId', 'width', 'height', 'fit'])('a source-image %s ownership round trip requires fresh point review', key => {
  const f = fixture(), peer = new Y.Doc();
  try {
    const review = f.actions.getGuidePointReview(f.id)!;
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const screen = (peer.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
    const original = screen.get(key);
    peer.transact(() => screen.set(key, original), {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    expect(f.draft().chapters[0]!.screens[0]).toEqual(f.screen);
    expect(() => f.actions.applyGuidePoint(f.id, review, { x: .5, y: .5 })).toThrow('changed');
    expect(f.point.toJSON()).toEqual({x: .25, y: .75});
    expect(f.room.history.undo).toHaveLength(0);
    expect(f.actions.applyGuidePoint(f.id, f.actions.getGuidePointReview(f.id)!, {x: .5, y: .5})).toBe(true);
  } finally { peer.destroy(); f.close(); }
});
test("Position Apply is one actor group, copies review and writes only changed coordinates including exact edges", async () => {
  const f = fixture();
  try {
    const review = f.actions.getGuidePointReview(f.id)!,
      y = f.point._map.get("y")!.id;
    let transactions = 0;
    f.doc.on("afterTransaction", (tx) => {
      if (tx.origin === f.room.undo.origin) transactions++;
    });
    expect(f.actions.applyGuidePoint(f.id, review, { x: 0, y: 0.75 })).toBe(
      true,
    );
    expect(transactions).toBe(1);
    expect(f.point._map.get("y")!.id).toEqual(y);
    expect(f.room.history.undo).toHaveLength(1);
    expect(review.point.x).toBe(0.25);
    expect(
      f.actions.applyGuidePoint(f.id, f.actions.getGuidePointReview(f.id)!, {
        x: 0,
        y: 0.75,
      }),
    ).toBe(true);
    expect(f.room.history.undo).toHaveLength(1);
    expect(transactions).toBe(1);
    f.actions.applyGuidePoint(f.id, f.actions.getGuidePointReview(f.id)!, {
      x: 1,
      y: 0,
    });
    expect(f.room.history.undo).toHaveLength(2);
    await f.room.history.run("undo", async () => {
      throw Error();
    });
    expect(f.point.toJSON()).toEqual({ x: 0, y: 0.75 });
  } finally {
    f.close();
  }
});
test("Peer coordinate away/back with equal value invalidates review; independent peer label does not", () => {
  const f = fixture(),
    peer = new Y.Doc();
  try {
    const review = f.actions.getGuidePointReview(f.id)!;
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const guide = (
        peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.id)!,
      point = guide.get("point") as Y.Map<number>;
    peer.transact(() => (guide.get("title") as Y.Text).insert(0, "Peer "), {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    expect(f.actions.applyGuidePoint(f.id, review, { x: 0.25, y: 0.75 })).toBe(
      true,
    );
    peer.transact(() => {
      point.set("x", 0.8);
      point.set("x", 0.25);
    }, {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    expect(f.point.get("x")).toBe(0.25);
    expect(() =>
      f.actions.applyGuidePoint(f.id, review, { x: 0.5, y: 0.5 }),
    ).toThrow("changed");
    expect(f.room.history.undo).toHaveLength(0);
    const copied = f.actions.getGuidePointReview(f.id)!;
    copied.point.x = 0.1;
    expect(f.point.get("x")).toBe(0.25);
  } finally {
    peer.destroy();
    f.close();
  }
});
test("Stale generation, hidden owner, busy and denied rooms cannot apply coordinates or expose reviews", () => {
  const f = fixture();
  try {
    const review = f.actions.getGuidePointReview(f.id)!;
    for (const key of ["pending", "unknown"] as const) {
      f.room.demoScreens.view[key] = true;
      expect(f.actions.getGuidePointReview(f.id)).toBeNull();
      expect(() =>
        f.actions.applyGuidePoint(f.id, review, { x: 0.5, y: 0.5 }),
      ).toThrow("Resolve");
      f.room.demoScreens.view[key] = false;
    }
    f.room.content.generation = 2;
    expect(() =>
      f.actions.applyGuidePoint(f.id, review, { x: 0.5, y: 0.5 }),
    ).toThrow("changed");
    f.room.content.generation = 1;
    f.room.stale = true;
    expect(f.actions.getGuidePointReview(f.id)).toBeNull();
    f.room.stale = false;
    f.room.denied = true;
    expect(f.actions.getGuidePointReview(f.id)).toBeNull();
    f.room.denied = false;
    deleteDemoScreen(
      f.doc,
      f.screen.id,
      demoScreenPlacement(f.draft(), f.screen.id),
      {},
    );
    expect(f.actions.getGuidePointReview(f.id)).toBeNull();
    expect(() =>
      f.actions.applyGuidePoint(f.id, review, { x: 0.5, y: 0.5 }),
    ).toThrow();
    expect(f.point.toJSON()).toEqual({ x: 0.25, y: 0.75 });
  } finally {
    f.close();
  }
});
test("Invalid exact coordinates leave native state/history untouched; actor position history remains bounded100", () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc);
    for (const next of [
      { x: -0.1, y: 0.5 },
      { x: NaN, y: 0.5 },
      { x: 0.5, y: 1.1 },
      { x: 0.5, y: 0.5, z: 1 },
    ])
      expect(() =>
        f.actions.applyGuidePoint(
          f.id,
          f.actions.getGuidePointReview(f.id)!,
          next,
        ),
      ).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(f.room.history.undo).toHaveLength(0);
    for (let i = 0; i < 105; i++)
      f.actions.applyGuidePoint(f.id, f.actions.getGuidePointReview(f.id)!, {
        x: (i + 1) / 106,
        y: 0.75,
      });
    expect(f.room.history.undo).toHaveLength(100);
  } finally {
    f.close();
  }
});
