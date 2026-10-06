import type { ActorDraftUndo, DemoTextNoteSave } from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoTextNoteSaveController } from "./draft-demo-text-note-save-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoTextNoteSaves: DraftDemoTextNoteSaveController;
};
/** Only a confirmed semantic change in the same live room enters actor history. */
export function createDraftDemoTextNoteSaveActions(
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
    async reviewDemoTextNoteSave(noteId: string) {
      const room = prepare(),
        review = await room.demoTextNoteSaves.review(noteId);
      confirmed(room);
      return review;
    },
    async changeDemoTextNoteSave(
      noteId: string,
      before: DemoTextNoteSave,
      after: DemoTextNoteSave,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoTextNoteSaves.change(
          noteId,
          before,
          after,
          revision,
        );
      confirmed(room);
      room.history.confirmDemoTextNoteSave(operation);
      return operation.noteId;
    },
    checkDemoTextNoteSave: () => getRoom()?.demoTextNoteSaves.check(),
    dismissDemoTextNoteSave: () =>
      getRoom()?.demoTextNoteSaves.dismissError(),
  };
}
