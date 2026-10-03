import type {
  ActorDraftUndo,
  DemoChapterInput,
  DemoChapter,
  DemoChapterPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoChapterController } from "./draft-demo-chapter-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoChapters: DraftDemoChapterController;
};
/** Chapter changes and confirmed selection belong only to the same live room. */
export function createDraftDemoChapterActions(getRoom: () => Room | null) {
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
    async reviewDemoChapterInsertion(placement: DemoChapterPlacement) {
      const room = prepare(),
        review = await room.demoChapters.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoChapter(
      input: DemoChapterInput,
      placement: DemoChapterPlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoChapters.create(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoChapter(operation);
      return operation.chapterId;
    },
    async reviewDemoChapterDeletion(chapterId: string) {
      const room = prepare(),
        review = await room.demoChapters.reviewDeletion(chapterId);
      confirmed(room);
      return review;
    },
    async deleteDemoChapter(
      chapterId: string,
      placement: DemoChapterPlacement,
      revision: number,
      chapter: DemoChapter,
    ) {
      const room = prepare(),
        operation = await room.demoChapters.delete(
          chapterId,
          placement,
          revision,
          chapter,
        );
      confirmed(room);
      room.history.confirmDemoChapter(operation);
      return operation.chapterId;
    },
    checkDemoChapter: () => getRoom()?.demoChapters.check(),
    dismissDemoChapter: () => getRoom()?.demoChapters.dismissError(),
    reviewDemoChapter: () => getRoom()?.demoChapters.dismissError(),
  };
}
