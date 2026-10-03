import type {
  ActorDraftUndo,
  DemoChapter,
  DemoChapterPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoChapterMoveController } from "./draft-demo-chapter-move-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoChapterMoves: DraftDemoChapterMoveController;
};
/** Chapter moves and their confirmed selection belong only to the same live room. */
export function createDraftDemoChapterMoveActions(getRoom: () => Room | null) {
  function prepare() {
    const room = getRoom();
    if (
      !room ||
      room.denied ||
      room.stale ||
      room.history.busy ||
      draftActionsUnresolved(room)
    )
      throw new Error("Resolve the current Draft action first.");
    room.undo.stopCapturing();
    return room;
  }
  function confirmed(room: Room) {
    if (getRoom() !== room || room.denied || room.stale)
      throw new Error(
        "The Draft changed. Reopen its current generation before continuing.",
      );
  }
  return {
    async reviewDemoChapterMove(chapterId: string, to: DemoChapterPlacement) {
      const room = prepare(),
        review = await room.demoChapterMoves.review(chapterId, to);
      confirmed(room);
      return review;
    },
    async moveDemoChapter(
      chapter: DemoChapter,
      from: DemoChapterPlacement,
      to: DemoChapterPlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoChapterMoves.move(chapter, from, to, revision);
      confirmed(room);
      room.history.confirmDemoChapterMove(operation);
      return operation.chapterId;
    },
    checkDemoChapterMove: () => getRoom()?.demoChapterMoves.check(),
    dismissDemoChapterMove: () => getRoom()?.demoChapterMoves.dismissError(),
    reviewDemoChapterMoveError: () => getRoom()?.demoChapterMoves.dismissError(),
  };
}
