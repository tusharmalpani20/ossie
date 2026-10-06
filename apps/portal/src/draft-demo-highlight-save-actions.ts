import type { ActorDraftUndo, DemoHighlightSave } from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoHighlightSaveController } from "./draft-demo-highlight-save-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoHighlightSaves: DraftDemoHighlightSaveController;
};
/** Only a confirmed semantic change in the same live room enters actor history. */
export function createDraftDemoHighlightSaveActions(
  getRoom: () => Room | null,
) {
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
    async reviewDemoHighlightSave(highlightId: string) {
      const room = prepare(),
        review = await room.demoHighlightSaves.review(highlightId);
      confirmed(room);
      return review;
    },
    async changeDemoHighlightSave(
      highlightId: string,
      before: DemoHighlightSave,
      after: DemoHighlightSave,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoHighlightSaves.change(
          highlightId,
          before,
          after,
          revision,
        );
      confirmed(room);
      room.history.confirmDemoHighlightSave(operation);
      return operation.highlightId;
    },
    checkDemoHighlightSave: () => getRoom()?.demoHighlightSaves.check(),
    dismissDemoHighlightSave: () =>
      getRoom()?.demoHighlightSaves.dismissError(),
    reviewDemoHighlightSaveError: () =>
      getRoom()?.demoHighlightSaves.dismissError(),
  };
}
