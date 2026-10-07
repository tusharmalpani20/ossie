import { requireScreenshot } from "./test-demo-screenshot";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, replaceDemoScreenImage, restoreDemoScreenImage, type DemoDraft, type DemoScreenReplacementOperation } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("demo", "Demo", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Captured", altText: "Workspace", sourceUrl: null, click: { x: .25, y: .75 } }]).state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  const screen = () => requireScreenshot((decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft).chapters[0]!.screens[0]!);
  let revision = 1;
  function replace(keepGuides: boolean) {
    const result = replaceDemoScreenImage(doc, screen().id, screen(), { assetId: createId(), altText: "Changed workspace", width: 360, height: 640, fit: "contain", keepGuides }, {});
    const operation: DemoScreenReplacementOperation = { operationId: crypto.randomUUID(), action: "replace", screenId: result.before.id, beforeDigest: "a".repeat(64), afterDigest: "b".repeat(64), sourceOperationId: null, generation: 1, revision: ++revision, history: result };
    history.confirmDemoScreenReplacement(operation);
    return operation;
  }
  return { doc, actor, history, screen, replace, nextRevision: () => ++revision, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}

test("sequential replacements retain original comparisons and share the latest family UUID through Undo-all/Redo-all", async () => {
  const f = fixture(), original = structuredClone(f.screen());
  const map = (f.doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>).get(original.id)!;
  const containers = [map, map.get("title"), map.get("altText"), map.get("overlayOrder")];
  try {
    const a = f.replace(true), b = f.replace(false), frozenA = structuredClone(a.history!), frozenB = structuredClone(b.history!);
    // Mutating a caller's receipt must not mutate the retained actor comparison.
    a.history!.before.altText = "Caller mutation";
    f.history.confirmDemoScreenReplacement(b);
    expect(f.history.undo).toHaveLength(2);
    let latest = b.operationId;
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [direction, async () => { throw Error("Unexpected Document move"); }];
      args[21] = async (entry, d, expected) => {
        expect(expected).toBe(latest);
        const frozen = entry.sourceOperationId === a.operationId ? frozenA : frozenB;
        expect({ before: entry.before, after: entry.after }).toEqual(frozen);
        const result = restoreDemoScreenImage(f.doc, entry.screenId, d === "undo" ? entry.after : entry.before, d === "undo" ? entry.before : entry.after, {});
        latest = crypto.randomUUID();
        return { operationId: latest, action: d, screenId: entry.screenId, beforeDigest: "c".repeat(64), afterDigest: "d".repeat(64), sourceOperationId: entry.sourceOperationId, generation: 1, revision: f.nextRevision(), history: null };
      };
      return f.history.run(...args);
    };
    await run("undo"); expect(f.screen()).toEqual(frozenB.before);
    await run("undo"); expect(f.screen()).toEqual(original);
    await run("redo"); expect(f.screen()).toEqual(frozenA.after);
    await run("redo"); expect(f.screen()).toEqual(frozenB.after);
    expect([map, map.get("title"), map.get("altText"), map.get("overlayOrder")]).toEqual(containers);
    expect(f.history.undo).toHaveLength(2);
  } finally { f.close(); }
});

test("a refused replacement inverse stays available for explicit Skip and never advances chronology", async () => {
  const f = fixture();
  try {
    f.replace(false);
    const before = structuredClone(f.screen());
    const args: Parameters<DraftSessionHistory["run"]> = ["undo", async () => { throw Error("Unexpected Document move"); }];
    args[21] = async () => { throw Error("A peer changed this Screen. Review its current source."); };
    await expect(f.history.run(...args)).rejects.toThrow("peer changed");
    expect(f.history.undo).toHaveLength(1); expect(f.history.redo).toHaveLength(0);
    expect(f.screen()).toEqual(before); expect(f.history.busy).toBe(false);
    expect(f.history.unavailable).toContain("peer changed");
    f.history.skip("undo"); expect(f.history.undo).toHaveLength(0);
  } finally { f.close(); }
});
