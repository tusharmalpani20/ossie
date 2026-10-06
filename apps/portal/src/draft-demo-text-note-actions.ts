import type {
  ActorDraftUndo,
  DemoTextNoteInput,
  DemoTextNote,
  DemoTextNotePlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoTextNoteController } from "./draft-demo-text-note-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoTextNotes: DraftDemoTextNoteController;
};
/** Confirm creation or deletion only into the same current room's actor chronology. */
export function createDraftDemoTextNoteActions(getRoom: () => Room | null) {
  function prepare() {
    const room = getRoom();
    if (
      !room ||
      room.denied ||
      room.stale ||
      room.history.busy ||
      room.demoTextNotes.view.pending ||
      room.demoTextNotes.view.unknown ||
      draftActionsUnresolved(room)
    )
      throw Error("Resolve the current Draft action first.");
    room.undo.stopCapturing();
    return room;
  }
  function confirmed(room: Room) {
    if (getRoom() !== room || room.denied || room.stale)
      throw Error(
        "The Draft changed. Reopen its current generation before continuing.",
      );
  }
  return {
    async reviewDemoTextNoteInsertion(placement: DemoTextNotePlacement) {
      const room = prepare(),
        review = await room.demoTextNotes.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoTextNote(
      input: DemoTextNoteInput,
      placement: DemoTextNotePlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoTextNotes.create(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoTextNote(operation);
      return operation.noteId;
    },
    async reviewDemoTextNoteDeletion(noteId: string) {
      const room = prepare(),
        review = await room.demoTextNotes.reviewDeletion(noteId);
      confirmed(room);
      return review;
    },
    async deleteDemoTextNote(
      noteId: string,
      placement: DemoTextNotePlacement,
      revision: number,
      note: DemoTextNote,
    ) {
      const room = prepare(),
        operation = await room.demoTextNotes.delete(
          noteId,
          placement,
          revision,
          note,
        );
      confirmed(room);
      room.history.confirmDemoTextNote(operation);
      return operation.noteId;
    },
    checkDemoTextNote: () => getRoom()?.demoTextNotes.check(),
    dismissDemoTextNote: () => getRoom()?.demoTextNotes.dismissError(),
    reviewDemoTextNote: () => getRoom()?.demoTextNotes.dismissError(),
  };
}
