import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  type DemoDraft,
} from "@ossie/shared";
import { nativeDemoBoundary } from "./draft-demo-native-boundary";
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
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft.chapters[0]!.screens[0]!,
    guide = screen.overlays[0]!,
    map = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(
      guide.id,
    )!;
  return { doc, screen, guide, map };
}
test.each(['replace', 'clear', 'roundtrip'])('native actor boundary freezes active Screen crop %s ownership', action => {
  const f = fixture();
  try {
    const screen = (f.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
    const crop = { x: .1, y: .1, width: .8, height: .8 };
    if (action !== 'roundtrip') screen.set('crop', crop);
    const before = nativeDemoBoundary(f.doc);
    f.doc.transact(() => {
      if (action === 'roundtrip') { screen.set('crop', crop); screen.delete('crop'); }
      else if (action === 'clear') screen.delete('crop');
      else screen.set('crop', { ...crop });
    });
    expect(nativeDemoBoundary(f.doc)).not.toEqual(before);
  } finally { f.doc.destroy(); }
});
test("independently hidden Guide freezes surviving body and point ownership even with active parent", () => {
  for (const field of ["body", "point", "enabled"] as const) {
    const f = fixture();
    try {
      f.doc.transact(() => {
        f.map.set("screenId", f.screen.id);
        f.map.set("deleted", true);
        const order = (
          f.doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
        )
          .get(f.screen.id)!
          .get("overlayOrder") as Y.Array<string>;
        order.delete(0, 1);
        (f.map.get("body") as Y.Text).insert(0, "Retained");
      }, {});
      const before = nativeDemoBoundary(f.doc);
      f.doc.transact(() => {
        if (field === "body") {
          const body = f.map.get("body") as Y.Text;
          body.delete(0, body.length);
          body.insert(0, "Retained");
        } else if (field === "enabled") {
          f.map.set("enabled", true);
        } else {
          const point = f.map.get("point") as Y.Map<number>;
          point.set("x", point.get("x")!);
        }
      }, {});
      expect(nativeDemoBoundary(f.doc)).not.toEqual(before);
    } finally {
      f.doc.destroy();
    }
  }
});
test("managed Guide owner and deleted scalar Item ownership cannot be rewritten to equal values", () => {
  for (const field of ["screenId", "deleted"] as const) {
    const f = fixture();
    try {
      f.doc.transact(() => {
        f.map.set("screenId", f.screen.id);
        f.map.set("deleted", false);
      }, {});
      const before = nativeDemoBoundary(f.doc);
      f.doc.transact(() => f.map.set(field, f.map.get(field)), {});
      expect(nativeDemoBoundary(f.doc)).not.toEqual(before);
    } finally {
      f.doc.destroy();
    }
  }
});
import {
  ActorDraftUndo,
  createDemoGuide,
  removeDemoGuide,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
test("real independently hidden new Guide native equal-value body/owner rewrites cannot Undo or expose it", async () => {
  for (const kind of ["body", "owner"] as const) {
    const f = fixture(),
      id = createId(),
      gap = {
        screenId: f.screen.id,
        previousGuideId: f.guide.id,
        nextGuideId: null,
      };
    createDemoGuide(
      f.doc,
      id,
      {
        title: "Guide",
        accessibleText: "Target",
        point: { x: 0.5, y: 0.5 },
        destination: { type: "finish" },
      },
      gap,
      {},
    );
    const map = (
        f.doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(id)!,
      body = map.get("body") as Y.Text;
    f.doc.transact(() => body.insert(0, "Retained"), {});
    removeDemoGuide(f.doc, id, gap, {});
    const actor = new ActorDraftUndo(f.doc),
      history = new DraftSessionHistory(actor, () => {});
    try {
      f.doc.transact(() => {
        if (kind === "owner") map.set("screenId", f.screen.id);
        else {
          body.delete(0, body.length);
          body.insert(0, "Retained");
        }
      }, actor.origin);
      actor.stopCapturing();
      const bytes = Y.encodeStateAsUpdate(f.doc);
      await history.run("undo", async () => {
        throw Error("Unexpected move");
      });
      expect(history.unavailable).toContain("remains");
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
      expect(map.get("deleted")).toBe(true);
      expect(
        (decodeDraft(bytes) as DemoDraft).chapters[0]!.screens[0]!.overlays.map(
          (g) => g.id,
        ),
      ).toEqual([f.guide.id]);
      expect(f.map.has("deleted")).toBe(false);
    } finally {
      history.destroy();
      actor.destroy();
      f.doc.destroy();
    }
  }
});
