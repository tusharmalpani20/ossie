import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  deleteDemoScreen,
  demoScreenPlacement,
  editDraftGuideDestination,
  editDraftGuidePoint,
  type DemoDraft,
} from "@ossie/shared";
import { nativeDemoBoundary } from "./draft-demo-native-boundary";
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
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft().chapters[0]!.screens[0]!,
    guide = requireGuide(screen.overlays[0]!),
    map = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(
      guide.id,
    )!;
  // Mimic trusted pre-room preparation for legacy capture fixtures; never actor-owned adoption.
  if (map.get("body") === "")
    doc.transact(() => map.set("body", new Y.Text()), {});
  const body = map.get("body") as Y.Text,
    actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  return {
    doc,
    draft,
    screen,
    guide,
    map,
    body,
    actor,
    history,
    close() {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
const unexpected = async () => {
  throw Error("Unexpected structural move");
};
test("native boundary rejects an active Guide body with an unsupported retained container", () => {
  const f = fixture();
  try {
    f.doc.transact(() => f.map.set("body", new Y.Array()), {});
    expect(() => nativeDemoBoundary(f.doc)).toThrow("Guide body");
  } finally {
    f.close();
  }
});
test("active multiline Unicode body Undo/Redo preserves concurrent peer characters and retained container", async () => {
  const f = fixture(),
    peer = new Y.Doc();
  try {
    f.actor.edit(
      { type: "guide", id: f.guide.id, field: "body" },
      "Own 🐙\nbody",
    );
    f.actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const guide = (
        peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.guide.id)!,
      body = guide.get("body") as Y.Text;
    peer.transact(() => body.insert(body.length, "\nPeer text"), {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    await f.history.run("undo", unexpected);
    expect(f.body.toString()).toBe("\nPeer text");
    expect(f.history.unavailable).toBe("");
    await f.history.run("redo", unexpected);
    expect(f.body.toString()).toBe("Own 🐙\nbody\nPeer text");
    expect(f.map.get("body")).toBe(f.body);
  } finally {
    peer.destroy();
    f.close();
  }
});
test("native body container replacement/removal and legacy scalar adoption cannot be undone", async () => {
  for (const kind of ["replace", "remove", "adopt"] as const) {
    const f = fixture();
    try {
      if (kind === "adopt") f.doc.transact(() => f.map.set("body", ""), {});
      f.doc.transact(() => {
        if (kind === "remove") f.map.delete("body");
        else f.map.set("body", new Y.Text());
      }, f.actor.origin);
      f.actor.stopCapturing();
      const bytes = Y.encodeStateAsUpdate(f.doc),
        value = f.map.get("body");
      await f.history.run("undo", unexpected);
      expect(f.history.unavailable).toContain("remains");
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
      expect(f.map.get("body")).toBe(value);
      expect(f.history.undo).toHaveLength(1);
    } finally {
      f.close();
    }
  }
});
test("hidden equal-valued body character ownership rewrite stays unavailable despite canonical equality", async () => {
  const f = fixture();
  try {
    f.doc.transact(() => f.body.insert(0, "Retained"), {});
    deleteDemoScreen(
      f.doc,
      f.screen.id,
      demoScreenPlacement(f.draft(), f.screen.id),
      {},
    );
    f.doc.transact(() => {
      f.body.delete(0, f.body.length);
      f.body.insert(0, "Retained");
    }, f.actor.origin);
    f.actor.stopCapturing();
    const bytes = Y.encodeStateAsUpdate(f.doc);
    await f.history.run("undo", unexpected);
    expect(f.history.unavailable).toContain("remains");
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    expect(f.body.toString()).toBe("Retained");
    f.history.skip("undo");
    expect(f.history.undo).toHaveLength(0);
  } finally {
    f.close();
  }
});
test("body, point, label and semantic destination entries compose native actor chronology without altering peer work", async () => {
  const f = fixture();
  try {
    f.actor.edit(
      { type: "guide", id: f.guide.id, field: "body" },
      "Own body",
    );
    f.actor.stopCapturing();
    editDraftGuidePoint(f.doc, f.guide.id, { x: 0.6, y: 0.75 }, f.actor.origin);
    f.actor.stopCapturing();
    const source = crypto.randomUUID();
    editDraftGuideDestination(f.doc, f.guide.id, { type: "next" }, {});
    f.history.confirmDemoGuideDestination({
      operationId: source,
      action: "change",
      guideId: f.guide.id,
      before: { type: "finish" },
      after: { type: "next" },
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    });
    f.actor.edit(
      { type: "guide", id: f.guide.id, field: "title" },
      "Own title",
    );
    f.actor.stopCapturing();
    f.doc.transact(() => {
      (f.doc.getMap("draft").get("summary") as Y.Text).insert(
        0,
        "Peer summary",
      );
    }, {});
    let latest = source;
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        unexpected,
      ];
      args[19] = async (entry, d, current) => {
        expect(current).toBe(latest);
        const before = d === "undo" ? entry.after : entry.before,
          after = d === "undo" ? entry.before : entry.after;
        editDraftGuideDestination(f.doc, f.guide.id, after, {});
        latest = crypto.randomUUID();
        return {
          ...entry,
          operationId: latest,
          action: d,
          before,
          after,
          revision: 3,
        };
      };
      return f.history.run(...args);
    };
    for (let i = 0; i < 4; i++) await run("undo");
    expect(f.body.toString()).toBe("");
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).point.x).toBe(0.25);
    for (let i = 0; i < 4; i++) await run("redo");
    const guide = requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!);
    expect(guide.body).toBe("Own body");
    expect(guide.point.x).toBe(0.6);
    expect(guide.destination).toEqual({ type: "next" });
    expect(guide.title).toBe("Own title");
    expect(f.draft().summary).toBe("Peer summary");
    expect(f.map.get("body")).toBe(f.body);
  } finally {
    f.close();
  }
});
test("native Undo can correct an oversized active body, while Redo cannot restore invalid text", async () => {
  const f = fixture();
  try {
    f.doc.transact(() => f.body.insert(0, "x".repeat(100_001)), f.actor.origin);
    f.actor.stopCapturing();
    await f.history.run("undo", unexpected);
    expect(f.body.toString()).toBe("");
    expect(f.history.unavailable).toBe("");
    expect(f.map.get("body")).toBe(f.body);
    const bytes = Y.encodeStateAsUpdate(f.doc);
    await f.history.run("redo", unexpected);
    expect(f.history.unavailable).toContain("remains");
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    expect(f.history.redo).toHaveLength(1);
  } finally {
    f.close();
  }
});
