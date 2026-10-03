import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  ActorDraftUndo,
  buildBlankDraft,
  createId,
  decodeDraft,
} from "@ossie/shared";
import { api } from "./api";
import { DraftDemoChapterController } from "./draft-demo-chapter-controller";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftDemoChapterActions } from "./draft-demo-chapter-actions";
import { createDraftDemoScreenActions } from "./draft-demo-screen-actions";
for (const unresolved of ["pending", "unknown"] as const)
  test(`real Chapter and Screen facades exclude cross-family ${unresolved} review and creation`, async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "demo") throw Error();
    const id = createId(),
      actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {});
    let requests = 0;
    const request = (async () => {
      requests++;
      throw Error("Unexpected network request");
    }) as typeof api;
    const args = [
      id,
      1,
      doc,
      {} as HocuspocusProvider,
      () => {},
      async () => {},
      () => true,
      async () => {},
      request,
    ] as const;
    const demoChapters = new DraftDemoChapterController(...args),
      demoScreens = new DraftDemoScreenController(...args),
      room = {
        denied: false,
        stale: false,
        undo: actor,
        history,
        demoChapters,
        demoScreens,
      },
      chapterActions = createDraftDemoChapterActions(() => room),
      screenActions = createDraftDemoScreenActions(() => room);
    const chapterGap = {
        previousChapterId: draft.chapters[0]!.id,
        nextChapterId: null,
      },
      screenGap = {
        chapterId: draft.chapters[0]!.id,
        previousScreenId: null,
        nextScreenId: null,
      };
    try {
      demoChapters.view[unresolved] = true;
      await expect(
        screenActions.reviewDemoScreenInsertion(screenGap),
      ).rejects.toThrow("Resolve the current Draft action");
      await expect(
        screenActions.createDemoScreen(
          { assetId: createId(), title: "Screen", altText: "Image" },
          screenGap,
          1,
          { width: 800, height: 600 },
        ),
      ).rejects.toThrow("Resolve the current Draft action");
      demoChapters.view[unresolved] = false;
      demoScreens.view[unresolved] = true;
      await expect(
        chapterActions.reviewDemoChapterInsertion(chapterGap),
      ).rejects.toThrow("Resolve the current Draft action");
      await expect(
        chapterActions.createDemoChapter({ title: "Chapter" }, chapterGap, 1),
      ).rejects.toThrow("Resolve the current Draft action");
      expect(requests).toBe(0);
    } finally {
      demoChapters.destroy();
      demoScreens.destroy();
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  });
