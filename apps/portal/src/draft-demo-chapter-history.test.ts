import { test, expect } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildBlankDraft, createId } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
test("original Chapter creation joins actor100 chronology once and keeps immutable source orientation", () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    original = {
      operationId: crypto.randomUUID(),
      action: "create" as const,
      chapterId: createId(),
      placement: { previousChapterId: createId(), nextChapterId: null },
      chapterDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    };
  try {
    history.confirmDemoChapter(original);
    history.confirmDemoChapter(original);
    expect(history.undo).toHaveLength(1);
    original.placement.previousChapterId = createId();
    const entry = history.undo[0];
    expect(entry?.type).toBe("demoChapter");
    if (entry?.type !== "demoChapter") throw Error();
    expect(entry.chapter.sourceOperationId).toBe(original.operationId);
    expect(entry.chapter.placement).not.toEqual(original.placement);
    for (let i = 0; i < 101; i++) {
      actor.edit({ type: "draft", field: "summary" }, `Own ${i}`);
      actor.stopCapturing();
    }
    expect(history.undo).toHaveLength(100);
    history.confirmDemoChapter(original);
    expect(history.undo.some((entry) => entry.type === "demoChapter")).toBe(
      false,
    );
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("native Chapter Undo corrects invalid visible title but preserves hidden title value and ownership", async () => {
  const { createDemoChapter, removeDemoChapter, decodeDraft } =
    await import("@ossie/shared");
  for (const equalRewrite of [false, true]) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "demo") throw Error();
    const id = createId(),
      gap = { previousChapterId: draft.chapters[0]!.id, nextChapterId: null };
    createDemoChapter(doc, id, { title: "Original Chapter" }, gap, {});
    const actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {}),
      map = (doc.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>).get(
        id,
      )!,
      title = map.get("title") as Y.Text;
    try {
      doc.transact(() => {
        title.delete(0, title.length);
        title.insert(0, "x".repeat(256));
      }, actor.origin);
      actor.stopCapturing();
      await history.run("undo", async () => {
        throw Error();
      });
      expect(title.toString()).toBe("Original Chapter");
      if (!equalRewrite) {
        actor.edit({ type: "chapter", id, field: "title" }, "Own Chapter");
        actor.stopCapturing();
      }
      removeDemoChapter(doc, id, gap, {});
      if (equalRewrite) {
        doc.transact(() => {
          title.delete(0, title.length);
          title.insert(0, "Original Chapter");
        }, actor.origin);
        actor.stopCapturing();
      }
      const value = title.toString();
      await history.run("undo", async () => {
        throw Error();
      });
      expect(title.toString()).toBe(value);
      expect(history.unavailable).toContain("remains");
      expect(history.undo).toHaveLength(1);
    } finally {
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  }
});

test("Chapter, Screen and native labels Undo/Redo share one chronology without rebuilding retained containers", async () => {
  const {
    createDemoChapter,
    createDemoScreen,
    removeDemoChapter,
    restoreDemoChapter,
    removeDemoScreen,
    restoreDemoScreen,
    decodeDraft,
    editDraftLabel,
    demoChapterRecords,
  } = await import("@ossie/shared");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "demo") throw Error();
  const id = createId(),
    screenId = createId(),
    gap = { previousChapterId: draft.chapters[0]!.id, nextChapterId: null },
    screenGap = { chapterId: id, previousScreenId: null, nextScreenId: null };
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  try {
    createDemoChapter(doc, id, { title: "Original Chapter" }, gap, {});
    const chapterSource = crypto.randomUUID();
    history.confirmDemoChapter({
      operationId: chapterSource,
      action: "create",
      chapterId: id,
      placement: gap,
      chapterDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    });
    actor.edit({ type: "chapter", id, field: "title" }, "Own Chapter");
    actor.stopCapturing();
    createDemoScreen(
      doc,
      screenId,
      {
        assetId: createId(),
        title: "Original Screen",
        altText: "Original image",
      },
      800,
      600,
      screenGap,
      {},
    );
    const screenSource = crypto.randomUUID();
    history.confirmDemoScreen({
      operationId: screenSource,
      action: "create",
      screenId,
      placement: screenGap,
      screenDigest: "b".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 4,
    });
    actor.edit({ type: "screen", id: screenId, field: "title" }, "Own Screen");
    actor.stopCapturing();
    editDraftLabel(
      doc,
      { type: "draft", field: "summary" },
      "Peer introduction",
      {},
    );
    const chapter = (
        doc.getMap("draft").get("chapters") as Y.Map<Y.Map<unknown>>
      ).get(id)!,
      screen = (
        doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>
      ).get(screenId)!,
      identities = [
        chapter.get("title"),
        chapter.get("screenOrder"),
        screen.get("title"),
        screen.get("altText"),
        screen.get("overlayOrder"),
      ];
    let revision = 5,
      latestChapter = chapterSource,
      latestScreen = screenSource;
    const run = (direction: "undo" | "redo") =>
      history.run(
        direction,
        async () => {
          throw Error("Unexpected move");
        },
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        async (entry, _direction, latest) => {
          expect(entry.sourceOperationId).toBe(screenSource);
          expect(entry.action).toBe("create");
          expect(latest).toBe(latestScreen);
          if (direction === "undo")
            removeDemoScreen(doc, screenId, entry.placement, {});
          else restoreDemoScreen(doc, screenId, entry.placement, {});
          latestScreen = crypto.randomUUID();
          return {
            ...entry,
            operationId: latestScreen,
            action: direction === "undo" ? "remove" : "restore",
            revision: ++revision,
          };
        },
        async (entry, _direction, latest) => {
          expect(entry.sourceOperationId).toBe(chapterSource);
          expect(entry.action).toBe("create");
          expect(latest).toBe(latestChapter);
          if (direction === "undo")
            removeDemoChapter(doc, id, entry.placement, {});
          else restoreDemoChapter(doc, id, entry.placement, {});
          latestChapter = crypto.randomUUID();
          return {
            ...entry,
            operationId: latestChapter,
            action: direction === "undo" ? "remove" : "restore",
            revision: ++revision,
          };
        },
      );
    for (let i = 0; i < 4; i++) await run("undo");
    expect(demoChapterRecords(doc).find((c) => c.id === id)).toMatchObject({
      deleted: true,
      chapter: { title: "Original Chapter", screens: [] },
    });
    for (let i = 0; i < 4; i++) await run("redo");
    expect([
      chapter.get("title"),
      chapter.get("screenOrder"),
      screen.get("title"),
      screen.get("altText"),
      screen.get("overlayOrder"),
    ]).toEqual(identities);
    const current = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (current.kind !== "demo") throw Error();
    expect(current.chapters[1]!.title).toBe("Own Chapter");
    expect(current.chapters[1]!.screens[0]!.title).toBe("Own Screen");
    expect(current.summary).toBe("Peer introduction");
    expect(history.unavailable).toBe("");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("unavailable Chapter inverse retains source and actor history until explicit Skip", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {}),
    source = crypto.randomUUID();
  try {
    history.confirmDemoChapter({
      operationId: source,
      action: "create",
      chapterId: createId(),
      placement: { previousChapterId: createId(), nextChapterId: null },
      chapterDigest: "a".repeat(64),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
    });
    await expect(
      history.run(
        "undo",
        async () => {
          throw Error();
        },
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        async (entry, _direction, latest) => {
          expect(entry.sourceOperationId).toBe(source);
          expect(latest).toBe(source);
          throw Error("Another editor changed this Chapter");
        },
      ),
    ).rejects.toThrow("Another editor");
    expect(history.undo).toHaveLength(1);
    expect(history.redo).toHaveLength(0);
    expect(history.unavailable).toContain("skip");
    history.skip("undo");
    expect(history.undo).toHaveLength(0);
    expect(history.unavailable).toBe("");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});
