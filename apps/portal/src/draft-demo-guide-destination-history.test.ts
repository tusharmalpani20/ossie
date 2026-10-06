import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  editDraftGuideDestination,
  editDraftGuidePoint,
  type DemoDraft,
  type DemoGuideDestinationOperation,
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
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  return {
    doc,
    actor,
    history,
    draft,
    guideId: requireGuide(draft().chapters[0]!.screens[0]!.overlays[0]!).id,
    close() {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
function receipt(id: string, revision = 2): DemoGuideDestinationOperation {
  return {
    operationId: crypto.randomUUID(),
    action: "change",
    guideId: id,
    before: { type: "finish" },
    after: { type: "next" },
    sourceOperationId: null,
    generation: 1,
    revision,
  };
}
test("destination chronology composes own native point and label Undo/Redo without restoring peer work", async () => {
  const f = fixture(),
    source = receipt(f.guideId);
  let latest = source.operationId,
    revision = 2;
  try {
    f.actor.edit(
      { type: "guide", id: f.guideId, field: "title" },
      "Own Continue",
    );
    f.actor.stopCapturing();
    editDraftGuideDestination(f.doc, f.guideId, { type: "next" }, {});
    f.history.confirmDemoGuideDestination(source);
    editDraftGuidePoint(f.doc, f.guideId, { x: 0.6, y: 0.75 }, f.actor.origin);
    f.actor.stopCapturing();
    const guide = (
        f.doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
      ).get(f.guideId)!,
      destination = guide.get("destination");
    f.doc.transact(() => {
      (f.doc.getMap("draft").get("summary") as Y.Text).insert(
        0,
        "Peer summary",
      );
    }, {});
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
      ];
      args[19] = async (entry, d, expected) => {
        expect(expected).toBe(latest);
        expect(entry.sourceOperationId).toBe(source.operationId);
        expect(entry.before).toEqual(source.before);
        expect(entry.after).toEqual(source.after);
        const before = d === "undo" ? entry.after : entry.before,
          after = d === "undo" ? entry.before : entry.after;
        editDraftGuideDestination(f.doc, f.guideId, after, {});
        latest = crypto.randomUUID();
        return {
          ...entry,
          operationId: latest,
          action: d,
          before,
          after,
          revision: ++revision,
        };
      };
      return f.history.run(...args);
    };
    for (let i = 0; i < 3; i++) await run("undo");
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).title).toBe(
      "Continue",
    );
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual(
      { type: "finish" },
    );
    for (let i = 0; i < 3; i++) await run("redo");
    const actual = requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!);
    expect(actual.title).toBe("Own Continue");
    expect(actual.destination).toEqual({ type: "next" });
    expect(actual.point.x).toBe(0.6);
    expect(f.draft().summary).toBe("Peer summary");
    expect(guide.get("destination")).toBe(destination);
    expect(f.history.unavailable).toBe("");
  } finally {
    f.close();
  }
});
test("destination history copies sources, deduplicates, bounds actor100 and retains blocked entry until Skip", async () => {
  const f = fixture(),
    r = receipt(f.guideId),
    original = structuredClone(r);
  try {
    f.history.confirmDemoGuideDestination(r);
    f.history.confirmDemoGuideDestination(r);
    r.before = { type: "next" };
    expect(f.history.undo).toHaveLength(1);
    const e = f.history.undo[0];
    if (e?.type !== "demoGuideDestination") throw Error("Expected destination");
    expect(e.destination.before).toEqual(original.before);
    for (let i = 3; i < 105; i++)
      f.history.confirmDemoGuideDestination(receipt(f.guideId, i));
    expect(f.history.undo).toHaveLength(100);
    const args: Parameters<DraftSessionHistory["run"]> = [
      "undo",
      async () => {
        throw Error("Unexpected");
      },
    ];
    args[19] = async () => {
      throw Error("Peer changed destination");
    };
    await expect(f.history.run(...args)).rejects.toThrow(
      "Peer changed destination",
    );
    expect(f.history.undo).toHaveLength(100);
    f.history.skip("undo");
    expect(f.history.undo).toHaveLength(99);
  } finally {
    f.close();
  }
});
test("repeated own changes retain each immutable orientation while advancing one latest destination UUID", async () => {
  const f = fixture(),
    first = receipt(f.guideId, 2),
    second = {
      ...receipt(f.guideId, 3),
      before: { type: "next" as const },
      after: { type: "finish" as const },
    };
  let latest = second.operationId,
    revision = 3;
  try {
    f.history.confirmDemoGuideDestination(first);
    f.history.confirmDemoGuideDestination(second);
    const run = async (direction: "undo" | "redo", expected: string) => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected");
        },
      ];
      args[19] = async (entry, d, current) => {
        expect(entry.sourceOperationId).toBe(expected);
        expect(current).toBe(latest);
        const original = expected === first.operationId ? first : second;
        expect(entry.before).toEqual(original.before);
        expect(entry.after).toEqual(original.after);
        latest = crypto.randomUUID();
        return {
          ...entry,
          operationId: latest,
          action: d,
          before: d === "undo" ? entry.after : entry.before,
          after: d === "undo" ? entry.before : entry.after,
          revision: ++revision,
        };
      };
      await f.history.run(...args);
    };
    await run("undo", second.operationId);
    await run("undo", first.operationId);
    await run("redo", first.operationId);
    await run("redo", second.operationId);
    expect(f.history.undo).toHaveLength(2);
    expect(f.history.redo).toHaveLength(0);
  } finally {
    f.close();
  }
});
