import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  createDemoGuide,
  deleteDemoGuide,
  demoGuidePlacement,
  removeDemoGuide,
  restoreDemoGuide,
  editDraftGuidePoint,
  editDraftGuideAppearance,
  editDraftGuideDestination,
  type DemoDraft,
  type DemoGuideOperation,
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
        instruction: "Captured",
        altText: "Workspace",
        sourceUrl: null,
        click: { x: 0.25, y: 0.75 },
      },
    ]).state,
  );
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screen = draft().chapters[0]!.screens[0]!;
  return {
    doc,
    actor,
    history,
    draft,
    screen,
    close() {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
function receipt(
  guideId: string,
  screenId: string,
  revision: number,
): DemoGuideOperation {
  return {
    operationId: crypto.randomUUID(),
    action: "create",
    guideId,
    placement: { screenId, previousGuideId: null, nextGuideId: null },
    guideDigest: "a".repeat(64),
    sourceOperationId: null,
    generation: 1,
    revision,
  };
}
test("Guide creation, native title/body/point and semantic destination Undo-allRedo-all preserve captured peer work and all containers", async () => {
  const f = fixture(),
    id = createId(),
    gap = {
      screenId: f.screen.id,
      previousGuideId: requireGuide(f.screen.overlays[0]!).id,
      nextGuideId: null,
    },
    source = crypto.randomUUID(),
    destinationSource = crypto.randomUUID();
  let revision = 2,
    latestGuide = source,
    latestDestination = destinationSource;
  try {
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
    f.history.confirmDemoGuide({
      ...receipt(id, f.screen.id, 2),
      operationId: source,
      placement: gap,
    });
    f.actor.edit({ type: "guide", id, field: "title" }, "Own Guide");
    f.actor.stopCapturing();
    f.actor.edit({ type: "guide", id, field: "body" }, "Own 🐙\nbody");
    f.actor.stopCapturing();
    editDraftGuidePoint(f.doc, id, { x: 0.6, y: 0.5 }, f.actor.origin);
    f.actor.stopCapturing();
    editDraftGuideDestination(f.doc, id, { type: "next" }, {});
    f.history.confirmDemoGuideDestination({
      operationId: destinationSource,
      action: "change",
      guideId: id,
      before: { type: "finish" },
      after: { type: "next" },
      sourceOperationId: null,
      generation: 1,
      revision: ++revision,
    });
    const overlays = f.doc.getMap("draft").get("overlays") as Y.Map<
        Y.Map<unknown>
      >,
      map = overlays.get(id)!,
      containers = [
        map,
        map.get("title"),
        map.get("body"),
        map.get("accessibleText"),
        map.get("point"),
        map.get("destination"),
      ],
      peer = overlays.get(requireGuide(f.screen.overlays[0]!).id)!;
    f.doc.transact(() => {
      (peer.get("body") as Y.Text).insert(0, "Peer captured body");
      (f.doc.getMap("draft").get("summary") as Y.Text).insert(
        0,
        "Peer Summary",
      );
    }, {});
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
      ];
      args[19] = async (e, d, latest) => {
        expect(latest).toBe(latestDestination);
        editDraftGuideDestination(
          f.doc,
          id,
          d === "undo" ? e.before : e.after,
          {},
        );
        latestDestination = crypto.randomUUID();
        return {
          ...e,
          operationId: latestDestination,
          action: d,
          before: d === "undo" ? e.after : e.before,
          after: d === "undo" ? e.before : e.after,
          revision: ++revision,
        };
      };
      args[20] = async (e, d, latest) => {
        expect(latest).toBe(latestGuide);
        expect(e.sourceOperationId).toBe(source);
        expect(e.action).toBe("create");
        if (d === "undo") removeDemoGuide(f.doc, id, e.placement, {});
        else restoreDemoGuide(f.doc, id, e.placement, {});
        latestGuide = crypto.randomUUID();
        return {
          ...e,
          operationId: latestGuide,
          action: d === "undo" ? "remove" : "restore",
          revision: ++revision,
        };
      };
      return f.history.run(...args);
    };
    expect(f.history.undo).toHaveLength(5);
    for (let i = 0; i < 5; i++) await run("undo");
    expect(
      f.draft().chapters[0]!.screens[0]!.overlays.map((g) => g.id),
    ).toEqual([requireGuide(f.screen.overlays[0]!).id]);
    expect(map.get("deleted")).toBe(true);
    for (let i = 0; i < 5; i++) await run("redo");
    const actual = requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[1]!);
    expect(actual.title).toBe("Own Guide");
    expect(actual.body).toBe("Own 🐙\nbody");
    expect(actual.point.x).toBe(0.6);
    expect(actual.destination).toEqual({ type: "next" });
    expect([
      map,
      map.get("title"),
      map.get("body"),
      map.get("accessibleText"),
      map.get("point"),
      map.get("destination"),
    ]).toEqual(containers);
    expect((peer.get("body") as Y.Text).toString()).toBe("Peer captured body");
    expect(f.draft().summary).toBe("Peer Summary");
    expect(f.history.unavailable).toBe("");
  } finally {
    f.close();
  }
});
test("Guide lifecycle copies sources, deduplicates, bounds actor100 and keeps failed inverse until explicit Skip", async () => {
  const f = fixture(),
    r = receipt(createId(), f.screen.id, 2),
    original = structuredClone(r);
  try {
    f.history.confirmDemoGuide(r);
    f.history.confirmDemoGuide(r);
    r.placement.screenId = createId();
    expect(f.history.undo).toHaveLength(1);
    const e = f.history.undo[0];
    if (e?.type !== "demoGuide") throw Error("Expected Guide");
    expect(e.guide.placement).toEqual(original.placement);
    expect(e.guide.sourceOperationId).toBe(original.operationId);
    for (let i = 3; i < 105; i++)
      f.history.confirmDemoGuide(receipt(createId(), f.screen.id, i));
    expect(f.history.undo).toHaveLength(100);
    const args: Parameters<DraftSessionHistory["run"]> = [
      "undo",
      async () => {
        throw Error("Unexpected");
      },
    ];
    args[20] = async () => {
      throw Error("Peer changed this Guide");
    };
    await expect(f.history.run(...args)).rejects.toThrow(
      "Peer changed this Guide",
    );
    expect(f.history.undo).toHaveLength(100);
    f.history.skip("undo");
    expect(f.history.undo).toHaveLength(99);
  } finally {
    f.close();
  }
});

test("captured native appearance, body and point edits compose with permanent deletion adoption and source orientation", async () => {
  const f = fixture(),
    id = requireGuide(f.screen.overlays[0]!).id;
  const map = (
    f.doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>
  ).get(id)!;
  const containers = [
    map,
    map.get("title"),
    map.get("body"),
    map.get("accessibleText"),
    map.get("point"),
    map.get("destination"),
  ];
  const original = requireGuide(f.screen.overlays[0]!);
  let revision = 2,
    latest = crypto.randomUUID();
  const source = latest;
  try {
    editDraftGuideAppearance(f.doc, id, { placement: "left", pointerVisible: false }, f.actor.origin);
    f.actor.stopCapturing();
    f.actor.edit({ type: "guide", id, field: "body" }, "Own body 🐙");
    f.actor.stopCapturing();
    editDraftGuidePoint(f.doc, id, { x: 0.5, y: 0.75 }, f.actor.origin);
    f.actor.stopCapturing();
    const placement = demoGuidePlacement(f.draft(), id);
    deleteDemoGuide(f.doc, id, placement, {});
    f.history.confirmDemoGuide({
      ...receipt(id, f.screen.id, revision),
      action: "delete",
      operationId: source,
      placement,
    });
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
      ];
      args[20] = async (entry, d, guard) => {
        expect(entry.action).toBe("delete");
        expect(entry.sourceOperationId).toBe(source);
        expect(guard).toBe(latest);
        if (d === "undo") restoreDemoGuide(f.doc, id, entry.placement, {});
        else removeDemoGuide(f.doc, id, entry.placement, {});
        latest = crypto.randomUUID();
        return {
          ...entry,
          operationId: latest,
          action: d === "undo" ? "restore" : "remove",
          revision: ++revision,
        };
      };
      return f.history.run(...args);
    };
    expect(f.history.undo).toHaveLength(4);
    await run("undo");
    await run("undo");
    await run("undo");
    await run("undo");
    expect(f.draft().chapters[0]!.screens[0]!.overlays[0]).toEqual(original);
    expect(map.get("deleted")).toBe(false);
    expect(map.get("screenId")).toBe(f.screen.id);
    await run("redo");
    await run("redo");
    await run("redo");
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).appearance).toEqual({ placement: "left", pointerVisible: false });
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).body).toBe(
      "Own body 🐙",
    );
    expect(requireGuide(f.draft().chapters[0]!.screens[0]!.overlays[0]!).point.x).toBe(0.5);
    await run("redo");
    expect(f.draft().chapters[0]!.screens[0]!.overlays).toHaveLength(0);
    expect([
      map,
      map.get("title"),
      map.get("body"),
      map.get("accessibleText"),
      map.get("point"),
      map.get("destination"),
    ]).toEqual(containers);
    expect(f.history.unavailable).toBe("");
  } finally {
    f.close();
  }
});
