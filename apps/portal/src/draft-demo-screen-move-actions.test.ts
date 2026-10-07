import type { DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  createId,
  decodeDraft,
  type DemoDraft,
  type DemoScreen,
} from "@ossie/shared";
import { api } from "./api";
import { DraftSessionHistory } from "./draft-session-history";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { DraftDemoScreenMoveController } from "./draft-demo-screen-move-controller";
import { createDraftDemoScreenActions } from "./draft-demo-screen-actions";
import { createDraftDemoScreenMoveActions } from "./draft-demo-screen-move-actions";
test("real Screen insertion and move facades exclude pending and unknown cross-family work", async () => {
  for (const status of ["pending", "unknown"] as const) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "").state);
    const actor = new ActorDraftUndo(doc),
      history = new DraftSessionHistory(actor, () => {});
    let requests = 0;
    const request = (async () => {
        requests++;
        throw Error("No request expected");
      }) as typeof api,
      contentId = createId();
    const common = [
      contentId,
      1,
      doc,
      {} as never,
      () => {},
      async () => {},
      () => true,
      async () => {},
      request,
    ] as const;
    const demoScreens = new DraftDemoScreenController(...common),
      demoScreenMoves = new DraftDemoScreenMoveController(...common);
    const room = {
        denied: false,
        stale: false,
        undo: actor,
        history,
        demoScreens,
        demoScreenMoves,
      },
      screenActions = createDraftDemoScreenActions(() => room),
      moveActions = createDraftDemoScreenMoveActions(() => room);
    const chapterId = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft)
        .chapters[0]!.id,
      gap = { chapterId, previousScreenId: null, nextScreenId: null },
      screen = {
        id: createId(),
        title: "Screen",
        altText: "Image",
        assetId: createId(),
        width: 800,
        height: 600,
        fit: "contain",
        overlays: [],
      } as DemoScreen;
    try {
      demoScreenMoves.view[status] = true;
      await expect(
        screenActions.reviewDemoScreenInsertion(gap),
      ).rejects.toThrow("Resolve");
      await expect(
        screenActions.createDemoScreen(
          { title: "Screen", altText: "Image", assetId: requireScreenshot(screen).assetId },
          gap,
          1,
          { width: 800, height: 600 },
        ),
      ).rejects.toThrow("Resolve");
      await expect(screenActions.createDemoCard({
        cardKind: "finish", title: "Research complete", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Thank you." }] }] },
        action: { title: "Finish", accessibleText: "Complete research", style: "primary", destination: { type: "finish" } },
      }, gap, 1)).rejects.toThrow("Resolve");
      demoScreenMoves.view[status] = false;
      demoScreens.view[status] = true;
      await expect(
        moveActions.reviewDemoScreenMove(screen.id, gap),
      ).rejects.toThrow("Resolve");
      await expect(
        moveActions.moveDemoScreen(
          screen,
          gap,
          { ...gap, chapterId: createId() },
          1,
        ),
      ).rejects.toThrow("Resolve");
      expect(requests).toBe(0);
    } finally {
      demoScreens.destroy();
      demoScreenMoves.destroy();
      history.destroy();
      actor.destroy();
      doc.destroy();
    }
  }
});
