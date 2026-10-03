import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, deleteDemoScreen, demoScreenPlacement, type DemoDraft } from "@ossie/shared";
import { nativeDemoBoundary } from "./draft-demo-native-boundary";
import { DraftSessionHistory } from "./draft-session-history";
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft("demo", "Demo", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Choose", altText: "Image", sourceUrl: null, click: { x: .25, y: .75 } }]).state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft, screen = draft().chapters[0]!.screens[0]!, id = screen.overlays[0]!.id, map = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(id)!, actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    return { doc, draft, screen, id, map, actor, history, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
test("Active appearance scalar Undo and Redo preserve peer pointer, prose and all containers", async () => {
    const f = fixture(), peer = new Y.Doc();
    try {
        const containers = [f.map, f.map.get("point"), f.map.get("destination"), f.map.get("body")];
        f.doc.transact(() => f.map.set("bubblePlacement", "left"), f.actor.origin);
        f.actor.stopCapturing();
        Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
        const peerMap = (peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!;
        peer.transact(() => { peerMap.set("pointerVisible", false); (peerMap.get("title") as Y.Text).insert(0, "Peer "); }, {});
        Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
        await f.history.run("undo", async () => { throw Error("Unexpected semantic action"); });
        expect(f.map.has("bubblePlacement")).toBe(false);
        expect(f.map.get("pointerVisible")).toBe(false);
        expect(f.history.unavailable).toBe("");
        await f.history.run("redo", async () => { throw Error("Unexpected semantic action"); });
        expect(f.map.get("bubblePlacement")).toBe("left");
        expect(f.map.get("pointerVisible")).toBe(false);
        expect((f.map.get("title") as Y.Text).toString()).toBe("Peer Choose");
        expect([f.map, f.map.get("point"), f.map.get("destination"), f.map.get("body")]).toEqual(containers);
    }
    finally {
        peer.destroy();
        f.close();
    }
});
test("Hidden appearance default roundtrip ownership cannot be changed by native Undo", async () => {
    const f = fixture();
    try {
        f.doc.transact(() => { f.map.set("bubblePlacement", "left"); f.map.delete("bubblePlacement"); }, {});
        deleteDemoScreen(f.doc, f.screen.id, demoScreenPlacement(f.draft(), f.screen.id), {});
        f.doc.transact(() => { f.map.set("bubblePlacement", "right"); f.map.delete("bubblePlacement"); }, f.actor.origin);
        f.actor.stopCapturing();
        const before = Y.encodeStateAsUpdate(f.doc), item = f.map._map.get("bubblePlacement")!.id;
        await f.history.run("undo", async () => { throw Error("Unexpected semantic action"); });
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        expect(f.map._map.get("bubblePlacement")!.id).toEqual(item);
        expect(f.history.unavailable).toContain("remains");
    }
    finally {
        f.close();
    }
});

test("Hidden native boundary retains absent appearance key tombstones after a default roundtrip", () => {
  const f = fixture();
  try {
    deleteDemoScreen(f.doc, f.screen.id, demoScreenPlacement(f.draft(), f.screen.id), {});
    const before = nativeDemoBoundary(f.doc);
    f.doc.transact(() => { f.map.set("pointerVisible", false); f.map.delete("pointerVisible"); }, {});
    expect(f.map.has("pointerVisible")).toBe(false);
    expect(nativeDemoBoundary(f.doc)).not.toEqual(before);
  } finally { f.close(); }
});

for (const scenario of [
  { name: "placement overwrite", key: "bubblePlacement", own: "left", peer: ["right"], final: "right" },
  { name: "placement reset to default", key: "bubblePlacement", own: "left", peer: [null], final: undefined },
  { name: "placement away and back to own value", key: "bubblePlacement", own: "left", peer: ["right", "left"], final: "left" },
  { name: "pointer reset to default", key: "pointerVisible", own: false, peer: [null], final: undefined },
] as const) {
  test(`Actor Undo cannot resurrect a superseded scalar after peer ${scenario.name}`, async () => {
    const f = fixture(), peer = new Y.Doc();
    try {
      f.doc.transact(() => f.map.set(scenario.key, scenario.own), f.actor.origin);
      f.actor.stopCapturing();
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
      const peerMap = (peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!;
      for (const value of scenario.peer)
        peer.transact(() => {
          if (value === null) peerMap.delete(scenario.key);
          else peerMap.set(scenario.key, value);
        }, {});
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
      const before = Y.encodeStateAsUpdate(f.doc), item = { ...f.map._map.get(scenario.key)!.id };
      expect(f.map.get(scenario.key)).toBe(scenario.final);
      await f.history.run("undo", async () => { throw Error("Unexpected semantic action"); });
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
      expect(f.map.get(scenario.key)).toBe(scenario.final);
      expect(f.map._map.get(scenario.key)!.id).toEqual(item);
      expect(f.history.unavailable).toContain("remains");
      expect(f.history.undo).toHaveLength(1);
      expect(f.history.redo).toHaveLength(0);
      // A superseded group stays visible until explicit Skip and cannot create Redo work.
      f.history.skip("undo");
      expect(f.history.undo).toHaveLength(0);
      expect(f.history.redo).toHaveLength(0);
      expect(f.history.unavailable).toBe("");
    } finally { peer.destroy(); f.close(); }
  });
}

test("Actor Redo cannot replace a peer placement committed after its own Undo", async () => {
  const f = fixture(), peer = new Y.Doc();
  try {
    f.doc.transact(() => f.map.set("bubblePlacement", "left"), f.actor.origin);
    f.actor.stopCapturing();
    await f.history.run("undo", async () => { throw Error("Unexpected semantic action"); });
    expect(f.map.has("bubblePlacement")).toBe(false);
    expect(f.history.redo).toHaveLength(1);
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const peerMap = (peer.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(f.id)!;
    peer.transact(() => peerMap.set("bubblePlacement", "top"), {});
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), peer);
    const before = Y.encodeStateAsUpdate(f.doc), item = { ...f.map._map.get("bubblePlacement")!.id };
    await f.history.run("redo", async () => { throw Error("Unexpected semantic action"); });
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(f.map.get("bubblePlacement")).toBe("top");
    expect(f.map._map.get("bubblePlacement")!.id).toEqual(item);
    expect(f.history.unavailable).toContain("remains");
    expect(f.history.redo).toHaveLength(1);
    expect(f.history.undo).toHaveLength(0);
    f.history.skip("redo");
    expect(f.history.redo).toHaveLength(0);
    expect(f.history.unavailable).toBe("");
  } finally { peer.destroy(); f.close(); }
});
