import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  buildBlankDraft,
  createId,
  decodeDraft,
  createDemoChapter,
  createDemoScreen,
  deleteDemoChapter,
  restoreDeletedDemoChapter,
  removeDemoChapter,
  restoreDemoChapter,
  removeDemoScreen,
  restoreDemoScreen,
  moveDemoScreen,
  moveDemoChapter,
  type DemoDraft,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
for (const field of ["chapter", "screen", "guide"] as const)
  test(`Native captured ${field} edit before populated Chapter adoption composes Delete/Undo/native Undo/Redo`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(
      doc,
      buildCaptureDraft(
        "demo",
        "Demo",
        "Peer summary",
        [0, 1].map((i) => ({
          assetId: createId(),
          width: 800,
          height: 600,
          instruction: `Original ${i}`,
          altText: "Image",
          sourceUrl: null,
          click: { x: 0.25, y: 0.75 },
        })),
      ).state,
    );
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
      chapter = draft().chapters[0]!,
      screen = chapter.screens[0]!,
      guide = screen.overlays[0]!,
      survivor = createId();
    createDemoChapter(
      doc,
      survivor,
      { title: "Survivor" },
      { previousChapterId: chapter.id, nextChapterId: null },
      {},
    );
    const root = doc.getMap("draft"),
      chapterMap = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(
        chapter.id,
      )!,
      screenMap = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(
        screen.id,
      )!,
      guideMap = (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(guide.id)!,
      gap = { previousChapterId: null, nextChapterId: survivor };
    const containers = () => [
        chapterMap,
        chapterMap.get("title"),
        chapterMap.get("screenOrder"),
        screenMap,
        screenMap.get("title"),
        screenMap.get("altText"),
        screenMap.get("overlayOrder"),
        guideMap,
        guideMap.get("title"),
        guideMap.get("accessibleText"),
        guideMap.get("point"),
        guideMap.get("destination"),
      ],
      before = containers(),
      actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {}),
      source = crypto.randomUUID();
    let latest = source,
      revision = 2;
    const text = () =>
        field === "chapter"
          ? (chapterMap.get("title") as Y.Text).toString()
          : field === "screen"
            ? (screenMap.get("title") as Y.Text).toString()
            : (guideMap.get("accessibleText") as Y.Text).toString(),
      old = text();
    try {
      expect(chapterMap.has("deleted")).toBe(false);
      expect(screenMap.has("deleted")).toBe(false);
      actor.edit(
        field === "chapter"
          ? { type: "chapter", id: chapter.id, field: "title" }
          : field === "screen"
            ? { type: "screen", id: screen.id, field: "title" }
            : { type: "guide", id: guide.id, field: "accessibleText" },
        "Own native edit",
      );
      actor.stopCapturing();
      deleteDemoChapter(doc, chapter.id, gap, {});
      const original = {
        operationId: source,
        action: "delete" as const,
        chapterId: chapter.id,
        placement: gap,
        chapterDigest: "a".repeat(64),
        sourceOperationId: null,
        generation: 1,
        revision,
      };
      history.confirmDemoChapter(original);
      history.confirmDemoChapter(original);
      expect(history.undo).toHaveLength(2);
      const run = (direction: "undo" | "redo") => {
        const args: Parameters<DraftSessionHistory["run"]> = [
          direction,
          async () => {
            throw Error("Unexpected Document move");
          },
        ];
        args[16] = async (e, d, guard) => {
          expect(guard).toBe(latest);
          expect(e.action).toBe("delete");
          expect(e.sourceOperationId).toBe(source);
          if (d === "undo")
            restoreDeletedDemoChapter(doc, e.chapterId, e.placement, {});
          else deleteDemoChapter(doc, e.chapterId, e.placement, {});
          latest = crypto.randomUUID();
          return {
            ...e,
            operationId: latest,
            action: d === "undo" ? "restore" : "remove",
            revision: ++revision,
          };
        };
        return history.run(...args);
      };
      await run("undo");
      expect(text()).toBe("Own native edit");
      expect(chapterMap.get("deleted")).toBe(false);
      expect(screenMap.get("deleted")).toBe(false);
      await run("undo");
      expect(text()).toBe(old);
      expect(history.unavailable).toBe("");
      await run("redo");
      expect(text()).toBe("Own native edit");
      await run("redo");
      expect(chapterMap.get("deleted")).toBe(true);
      expect(screenMap.get("deleted")).toBe(true);
      expect(containers()).toEqual(before);
      expect(
        (chapterMap.get("screenOrder") as Y.Array<string>).toArray(),
      ).toEqual(chapter.screens.map((s) => s.id));
      expect(draft().summary).toBe("Peer summary");
    } finally {
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
test("Chapter create, two Screen sources, native labels, Screen/Chapter moves and populated delete share original-oriented chronology", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    base = draft().chapters[0]!.id,
    chapterId = createId(),
    first = createId(),
    second = createId(),
    chapterGap = { previousChapterId: base, nextChapterId: null },
    chapterTo = { previousChapterId: null, nextChapterId: base };
  const firstGap = { chapterId, previousScreenId: null, nextScreenId: null },
    secondGap = { chapterId, previousScreenId: first, nextScreenId: null },
    firstFrom = { chapterId, previousScreenId: null, nextScreenId: second },
    firstTo = { chapterId, previousScreenId: second, nextScreenId: null };
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    chapterSource = crypto.randomUUID(),
    firstSource = crypto.randomUUID(),
    secondSource = crypto.randomUUID(),
    screenMoveSource = crypto.randomUUID(),
    chapterMoveSource = crypto.randomUUID(),
    deleteSource = crypto.randomUUID();
  let revision = 1,
    latestChapter = deleteSource,
    latestScreenMove = screenMoveSource,
    latestChapterMove = chapterMoveSource;
  const latestScreens = new Map([
    [first, firstSource],
    [second, secondSource],
  ]);
  try {
    createDemoChapter(doc, chapterId, { title: "Chapter" }, chapterGap, {});
    history.confirmDemoChapter({
      operationId: chapterSource,
      action: "create",
      chapterId,
      placement: chapterGap,
      chapterDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: ++revision,
    });
    for (const [id, source, gap] of [
      [first, firstSource, firstGap],
      [second, secondSource, secondGap],
    ] as const) {
      createDemoScreen(
        doc,
        id,
        {
          assetId: createId(),
          title: id === first ? "First" : "Second",
          altText: "Image",
        },
        800,
        600,
        gap,
        {},
      );
      history.confirmDemoScreen({
        operationId: source,
        action: "create",
        screenId: id,
        placement: gap,
        screenDigest: "b".repeat(64),
        sourceOperationId: null,
        generation: 1,
        revision: ++revision,
      });
    }
    actor.edit({ type: "screen", id: first, field: "title" }, "Own First");
    actor.stopCapturing();
    moveDemoScreen(doc, { screenId: first, from: firstFrom, to: firstTo }, {});
    history.confirmDemoScreenMove({
      operationId: screenMoveSource,
      action: "move",
      screenId: first,
      from: firstFrom,
      to: firstTo,
      screenDigest: "c".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: ++revision,
    });
    moveDemoChapter(doc, { chapterId, from: chapterGap, to: chapterTo }, {});
    history.confirmDemoChapterMove({
      operationId: chapterMoveSource,
      action: "move",
      chapterId,
      from: chapterGap,
      to: chapterTo,
      chapterDigest: "d".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: ++revision,
    });
    deleteDemoChapter(doc, chapterId, chapterTo, {});
    history.confirmDemoChapter({
      operationId: deleteSource,
      action: "delete",
      chapterId,
      placement: chapterTo,
      chapterDigest: "e".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: ++revision,
    });
    const root = doc.getMap("draft"),
      map = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(chapterId)!,
      screen = (root.get("screens") as Y.Map<Y.Map<unknown>>).get(first)!;
    const containers = () => [
        map,
        map.get("title"),
        map.get("screenOrder"),
        screen,
        screen.get("title"),
        screen.get("altText"),
        screen.get("overlayOrder"),
      ],
      before = containers();
    doc.transact(
      () => (root.get("summary") as Y.Text).insert(0, "Peer summary"),
      {},
    );
    const run = (direction: "undo" | "redo") => {
      const args: Parameters<DraftSessionHistory["run"]> = [
        direction,
        async () => {
          throw Error("Unexpected Document move");
        },
      ];
      args[15] = async (e, d, latest) => {
        expect(latest).toBe(latestScreens.get(e.screenId)!);
        expect(e.action).toBe("create");
        expect(e.sourceOperationId).toBe(
          e.screenId === first ? firstSource : secondSource,
        );
        if (d === "undo") removeDemoScreen(doc, e.screenId, e.placement, {});
        else restoreDemoScreen(doc, e.screenId, e.placement, {});
        const id = crypto.randomUUID();
        latestScreens.set(e.screenId, id);
        return {
          ...e,
          operationId: id,
          action: d === "undo" ? "remove" : "restore",
          revision: ++revision,
        };
      };
      args[16] = async (e, d, latest) => {
        expect(latest).toBe(latestChapter);
        expect(e.sourceOperationId).toBe(
          e.action === "delete" ? deleteSource : chapterSource,
        );
        const action =
          (d === "undo") !== (e.action === "delete") ? "remove" : "restore";
        if (e.action === "delete") {
          if (action === "restore")
            restoreDeletedDemoChapter(doc, chapterId, e.placement, {});
          else deleteDemoChapter(doc, chapterId, e.placement, {});
        } else {
          if (action === "restore")
            restoreDemoChapter(doc, chapterId, e.placement, {});
          else removeDemoChapter(doc, chapterId, e.placement, {});
        }
        latestChapter = crypto.randomUUID();
        return {
          ...e,
          operationId: latestChapter,
          action,
          revision: ++revision,
        };
      };
      args[17] = async (e, d, latest) => {
        expect(latest).toBe(latestScreenMove);
        expect(e.sourceOperationId).toBe(screenMoveSource);
        moveDemoScreen(
          doc,
          {
            screenId: first,
            from: d === "undo" ? e.to : e.from,
            to: d === "undo" ? e.from : e.to,
          },
          {},
        );
        latestScreenMove = crypto.randomUUID();
        return {
          ...e,
          operationId: latestScreenMove,
          action: d,
          revision: ++revision,
        };
      };
      args[18] = async (e, d, latest) => {
        expect(latest).toBe(latestChapterMove);
        expect(e.sourceOperationId).toBe(chapterMoveSource);
        moveDemoChapter(
          doc,
          {
            chapterId,
            from: d === "undo" ? e.to : e.from,
            to: d === "undo" ? e.from : e.to,
          },
          {},
        );
        latestChapterMove = crypto.randomUUID();
        return {
          ...e,
          operationId: latestChapterMove,
          action: d,
          revision: ++revision,
        };
      };
      return history.run(...args);
    };
    expect(history.undo).toHaveLength(7);
    for (let i = 0; i < 7; i++) await run("undo");
    expect(history.undo).toHaveLength(0);
    expect(draft().chapters).toHaveLength(1);
    for (let i = 0; i < 7; i++) await run("redo");
    expect(history.redo).toHaveLength(0);
    expect(map.get("deleted")).toBe(true);
    expect(screen.get("deleted")).toBe(true);
    expect((screen.get("title") as Y.Text).toString()).toBe("Own First");
    expect(containers()).toEqual(before);
    expect(draft().summary).toBe("Peer summary");
    expect(history.unavailable).toBe("");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});
for (const target of ["screenOrder", "guide"] as const)
  test(`Hidden populated Chapter native ${target} equal-value ownership rewrite remains unavailable until explicit Skip`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(
      doc,
      buildCaptureDraft(
        "demo",
        "Demo",
        "",
        [0, 1].map((i) => ({
          assetId: createId(),
          width: 800,
          height: 600,
          instruction: `Original ${i}`,
          altText: "Image",
          sourceUrl: null,
          click: { x: 0.25, y: 0.75 },
        })),
      ).state,
    );
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
      chapter = draft.chapters[0]!,
      survivor = createId();
    createDemoChapter(
      doc,
      survivor,
      { title: "Survivor" },
      { previousChapterId: chapter.id, nextChapterId: null },
      {},
    );
    deleteDemoChapter(
      doc,
      chapter.id,
      { previousChapterId: null, nextChapterId: survivor },
      {},
    );
    const actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {}),
      root = doc.getMap("draft"),
      map = (root.get("chapters") as Y.Map<Y.Map<unknown>>).get(chapter.id)!;
    try {
      doc.transact(() => {
        if (target === "screenOrder") {
          const order = map.get("screenOrder") as Y.Array<string>,
            ids = order.toArray();
          order.delete(0, order.length);
          order.insert(0, ids);
        } else {
          const guide = (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(
              chapter.screens[0]!.overlays[0]!.id,
            )!,
            text = guide.get("accessibleText") as Y.Text,
            value = text.toString();
          text.delete(0, text.length);
          text.insert(0, value);
        }
      }, actor.origin);
      actor.stopCapturing();
      const before = Y.encodeStateAsUpdate(doc);
      await history.run("undo", async () => {
        throw Error("Unexpected move");
      });
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
      expect(history.undo).toHaveLength(1);
      expect(history.redo).toHaveLength(0);
      expect(history.unavailable).toContain("remains");
      history.skip("undo");
      expect(history.undo).toHaveLength(0);
      expect(history.unavailable).toBe("");
      expect(map.get("deleted")).toBe(true);
    } finally {
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
