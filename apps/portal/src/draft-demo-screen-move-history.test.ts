import type {DemoScreenPlacement} from "@ossie/shared";
import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
test("Screen move chronology copies immutable original orientation and registers once", () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    h = new DraftSessionHistory(actor, () => {});
  const original = {
    operationId: crypto.randomUUID(),
    action: "move" as const,
    screenId: createId(),
    from: { chapterId: createId(), previousScreenId: null, nextScreenId: null },
    to: { chapterId: createId(), previousScreenId: null, nextScreenId: null },
    screenDigest: "a".repeat(64),
    sourceOperationId: null,
    generation: 1,
    revision: 2,
  };
  try {
    h.confirmDemoScreenMove(original);
    h.confirmDemoScreenMove(original);
    expect(h.undo).toHaveLength(1);
    const frozen = structuredClone(original);
    original.from.chapterId = createId();
    const e = h.undo[0];
    expect(e?.type).toBe("demoScreenMove");
    if (e?.type !== "demoScreenMove") throw Error();
    expect(e.move.from).toEqual(frozen.from);
    expect(e.move.sourceOperationId).toBe(frozen.operationId);
  } finally {
    h.destroy();
    actor.destroy();
    doc.destroy();
  }
});
import {
  createDemoChapter,
  createDemoScreen,
  removeDemoChapter,
  restoreDemoChapter,
  removeDemoScreen,
  restoreDemoScreen,
  moveDemoScreen,
  decodeDraft,
  demoScreenPlacement,
  type DemoDraft,
} from "@ossie/shared";
test("real Chapter/Screen/native/move Undo-all Redo-all preserves containers and peer summary", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    h = new DraftSessionHistory(actor, () => {});
  const base = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft)
      .chapters[0]!.id,
    chapterId = createId(),
    screenId = createId(),
    chapterSource = crypto.randomUUID(),
    screenSource = crypto.randomUUID(),
    moveSource = crypto.randomUUID();
  const chapterGap = { previousChapterId: base, nextChapterId: null },
    screenGap = { chapterId, previousScreenId: null, nextScreenId: null },
    to = { chapterId: base, previousScreenId: null, nextScreenId: null };
  try {
    createDemoChapter(doc, chapterId, { title: "New Chapter" }, chapterGap, {});
    h.confirmDemoChapter({
      operationId: chapterSource,
      action: "create",
      chapterId,
      placement: chapterGap,
      chapterDigest: "b".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    });
    createDemoScreen(
      doc,
      screenId,
      { assetId: createId(), title: "Original Screen", altText: "Image" },
      800,
      600,
      screenGap,
      {},
    );
    h.confirmDemoScreen({
      operationId: screenSource,
      action: "create",
      screenId,
      placement: screenGap,
      screenDigest: "c".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 3,
    });
    actor.edit({ type: "screen", id: screenId, field: "title" }, "Own title");
    actor.stopCapturing();
    moveDemoScreen(doc, { screenId, from: screenGap, to }, {});
    h.confirmDemoScreenMove({
      operationId: moveSource,
      action: "move",
      screenId,
      from: screenGap,
      to,
      screenDigest: "d".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 5,
    });
    const root = doc.getMap("draft"),
      chapter = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(chapterId)!,
      screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(screenId)!;
    const identities = [
      chapter,
      chapter.get("title"),
      chapter.get("screenOrder"),
      screen,
      screen.get("title"),
      screen.get("altText"),
      screen.get("overlayOrder"),
    ];
    doc.transact(() => {
      const summary = root.get("summary") as Y.Text;
      summary.insert(0, "Peer summary");
    }, {});
    let rev = 5,
      latestChapter = chapterSource,
      latestScreen = screenSource,
      latestMove = moveSource;
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
      ];
      args[15] = async (entry, d, latest) => {
        expect(latest).toBe(latestScreen);
        expect(entry.sourceOperationId).toBe(screenSource);
        if (d === "undo") removeDemoScreen(doc, screenId, entry.placement, {});
        else restoreDemoScreen(doc, screenId, entry.placement, {});
        latestScreen = crypto.randomUUID();
        return {
          ...entry,
          operationId: latestScreen,
          action: d === "undo" ? "remove" : "restore",
          revision: ++rev,
        };
      };
      args[16] = async (entry, d, latest) => {
        expect(latest).toBe(latestChapter);
        expect(entry.sourceOperationId).toBe(chapterSource);
        if (d === "undo")
          removeDemoChapter(doc, chapterId, entry.placement, {});
        else restoreDemoChapter(doc, chapterId, entry.placement, {});
        latestChapter = crypto.randomUUID();
        return {
          ...entry,
          operationId: latestChapter,
          action: d === "undo" ? "remove" : "restore",
          revision: ++rev,
        };
      };
      args[17] = async (entry, d, latest) => {
        expect(latest).toBe(latestMove);
        expect(entry.sourceOperationId).toBe(moveSource);
        expect(entry.action).toBe("move");
        expect(entry.from).toEqual(screenGap);
        expect(entry.to).toEqual(to);
        moveDemoScreen(
          doc,
          {
            screenId,
            from: d === "undo" ? entry.to : entry.from,
            to: d === "undo" ? entry.from : entry.to,
          },
          {},
        );
        latestMove = crypto.randomUUID();
        return {
          ...entry,
          operationId: latestMove,
          action: d,
          revision: ++rev,
        };
      };
      return h.run(...args);
    };
    for (let i = 0; i < 4; i++) await run("undo");
    expect(h.undo).toHaveLength(0);
    expect(
      (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft).chapters,
    ).toHaveLength(1);
    for (let i = 0; i < 4; i++) await run("redo");
    expect(h.redo).toHaveLength(0);
    expect(h.unavailable).toBe("");
    expect(
      demoScreenPlacement(
        decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
        screenId,
      ),
    ).toEqual(to);
    expect([
      chapter,
      chapter.get("title"),
      chapter.get("screenOrder"),
      screen,
      screen.get("title"),
      screen.get("altText"),
      screen.get("overlayOrder"),
    ]).toEqual(identities);
    expect((screen.get("title") as Y.Text).toString()).toBe("Own title");
    expect((root.get("summary") as Y.Text).toString()).toBe("Peer summary");
  } finally {
    h.destroy();
    actor.destroy();
    doc.destroy();
  }
});
test("Screen move eviction is bounded and conflict remains until explicit Skip", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    h = new DraftSessionHistory(actor, () => {});
  const source = {
    operationId: crypto.randomUUID(),
    action: "move" as const,
    screenId: createId(),
    from: { chapterId: createId(), previousScreenId: null, nextScreenId: null },
    to: { chapterId: createId(), previousScreenId: null, nextScreenId: null },
    screenDigest: "a".repeat(64),
    sourceOperationId: null,
    generation: 1,
    revision: 2,
  };
  try {
    h.confirmDemoScreenMove(source);
    const args: Parameters<DraftSessionHistory["run"]> = [
      "undo",
      async () => {
        throw Error();
      },
    ];
    args[17] = async () => {
      throw Error("Foreign target changed");
    };
    await expect(h.run(...args)).rejects.toThrow("Foreign target changed");
    expect(h.undo).toHaveLength(1);
    expect(h.unavailable).toContain("Foreign target changed");
    h.skip("undo");
    expect(h.undo).toHaveLength(0);
    h.confirmDemoScreenMove(source);
    expect(h.undo).toHaveLength(0);
    for (let i = 0; i < 101; i++) {
      h.confirmDemoScreenMove({
        ...source,
        operationId: crypto.randomUUID(),
        screenId: createId(),
        revision: 3 + i,
      });
    }
    expect(h.undo).toHaveLength(100);
    h.confirmDemoScreenMove(source);
    expect(h.undo).toHaveLength(100);
  } finally {
    h.destroy();
    actor.destroy();
    doc.destroy();
  }
});
import { buildCaptureDraft } from "@ossie/shared";
test("captured Screen move and native Guide history preserve unflagged maps and all Overlay containers", async () => {
  const inputs = [0, 1, 2].map((i) => ({
    assetId: createId(),
    width: 800,
    height: 600,
    instruction: `Guide ${i}`,
    altText: `Image ${i}`,
    sourceUrl: "https://example.test/page",
    click: { x: 0.5, y: 0.5 },
  }));
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("demo", "Captured", "", inputs).state);
  const actor = new ActorDraftUndo(doc),
    h = new DraftSessionHistory(actor, () => {});
  const initial = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    screenId = initial.chapters[0]!.screens[0]!.id,
    guideId = initial.chapters[0]!.screens[0]!.overlays[0]!.id;
  const root = doc.getMap("draft"),
    screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(screenId)!,
    guide = (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(guideId)!;
  const identities = [
    screen,
    screen.get("title"),
    screen.get("altText"),
    screen.get("overlayOrder"),
    guide,
    guide.get("title"),
    guide.get("accessibleText"),
    guide.get("point"),
    guide.get("destination"),
  ];
  const from = demoScreenPlacement(initial, screenId),
    to = {
      chapterId: initial.chapters[0]!.id,
      previousScreenId: initial.chapters[0]!.screens[2]!.id,
      nextScreenId: null,
    };
  let latest = crypto.randomUUID(),
    rev = 3;
  try {
    actor.edit(
      { type: "screen", id: screenId, field: "title" },
      "Own captured label",
    );
    actor.stopCapturing();
    moveDemoScreen(doc, { screenId, from, to }, {});
    const original = latest;
    h.confirmDemoScreenMove({
      operationId: latest,
      action: "move",
      screenId,
      from,
      to,
      screenDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: rev,
    });
    actor.edit(
      { type: "guide", id: guideId, field: "accessibleText" },
      "Own Guide label",
    );
    actor.stopCapturing();
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error();
        },
      ];
      args[17] = async (e, d, guard) => {
        expect(guard).toBe(latest);
        expect(e.sourceOperationId).toBe(original);
        moveDemoScreen(
          doc,
          {
            screenId,
            from: d === "undo" ? e.to : e.from,
            to: d === "undo" ? e.from : e.to,
          },
          {},
        );
        latest = crypto.randomUUID();
        return { ...e, action: d, operationId: latest, revision: ++rev };
      };
      return h.run(...args);
    };
    for (let i = 0; i < 3; i++) await run("undo");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(initial);
    for (let i = 0; i < 3; i++) await run("redo");
    expect(h.unavailable).toBe("");
    expect(
      demoScreenPlacement(
        decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
        screenId,
      ),
    ).toEqual(to);
    expect(screen.has("deleted")).toBe(false);
    expect([
      screen,
      screen.get("title"),
      screen.get("altText"),
      screen.get("overlayOrder"),
      guide,
      guide.get("title"),
      guide.get("accessibleText"),
      guide.get("point"),
      guide.get("destination"),
    ]).toEqual(identities);
    expect((guide.get("accessibleText") as Y.Text).toString()).toBe(
      "Own Guide label",
    );
  } finally {
    h.destroy();
    actor.destroy();
    doc.destroy();
  }
});
test("repeated own original moves advance latest guard while each inverse retains its original orientation", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    h = new DraftSessionHistory(actor, () => {});
  const chapterId = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft)
      .chapters[0]!.id,
    ids = [createId(), createId(), createId()];
  ids.forEach((id, i) =>
    createDemoScreen(
      doc,
      id,
      { assetId: createId(), title: `Screen ${i}`, altText: "Image" },
      800,
      600,
      { chapterId, previousScreenId: ids[i - 1] ?? null, nextScreenId: null },
      {},
    ),
  );
  const screenId = ids[1]!,
    from = { chapterId, previousScreenId: ids[0]!, nextScreenId: ids[2]! },
    first = { chapterId, previousScreenId: null, nextScreenId: ids[0]! },
    last = { chapterId, previousScreenId: ids[2]!, nextScreenId: null };
  let latest = "",
    rev = 3;
  const sources = new Map<
    string,
    { from: DemoScreenPlacement; to: DemoScreenPlacement }
  >();
  try {
    for (const [a, b] of [
      [from, first],
      [first, last],
    ]) {
      moveDemoScreen(doc, { screenId, from: a!, to: b! }, {});
      latest = crypto.randomUUID();
      sources.set(latest, { from: a!, to: b! });
      h.confirmDemoScreenMove({
        operationId: latest,
        action: "move",
        screenId,
        from: a!,
        to: b!,
        screenDigest: "a".repeat(64),
        sourceOperationId: null,
        generation: 1,
        revision: ++rev,
      });
    }
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error();
        },
      ];
      args[17] = async (e, d, guard) => {
        expect(guard).toBe(latest);
        expect(e.action).toBe("move");
        expect({ from: e.from, to: e.to }).toEqual(
          sources.get(e.sourceOperationId)!,
        );
        moveDemoScreen(
          doc,
          {
            screenId,
            from: d === "undo" ? e.to : e.from,
            to: d === "undo" ? e.from : e.to,
          },
          {},
        );
        latest = crypto.randomUUID();
        return { ...e, action: d, operationId: latest, revision: ++rev };
      };
      return h.run(...args);
    };
    await run("undo");
    await run("undo");
    expect(
      demoScreenPlacement(
        decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
        screenId,
      ),
    ).toEqual(from);
    await run("redo");
    await run("redo");
    expect(
      demoScreenPlacement(
        decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
        screenId,
      ),
    ).toEqual(last);
    expect(h.unavailable).toBe("");
  } finally {
    h.destroy();
    actor.destroy();
    doc.destroy();
  }
});
