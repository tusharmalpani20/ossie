import type {
  ActorDraftUndo,
  DemoHighlightInput,
  DemoHighlight,
  DemoHighlightPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoHighlightController } from "./draft-demo-highlight-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoHighlights: DraftDemoHighlightController;
};
/** Confirm creation or deletion only into the same current room's actor chronology. */
export function createDraftDemoHighlightActions(getRoom: () => Room | null) {
  function prepare() {
    const room = getRoom();
    if (
      !room ||
      room.denied ||
      room.stale ||
      room.history.busy ||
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
    async reviewDemoHighlightInsertion(placement: DemoHighlightPlacement) {
      const room = prepare(),
        review = await room.demoHighlights.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoHighlight(
      input: DemoHighlightInput,
      placement: DemoHighlightPlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoHighlights.create(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoHighlight(operation);
      return operation.highlightId;
    },
    async reviewDemoHighlightDeletion(highlightId: string) {
      const room = prepare(),
        review = await room.demoHighlights.reviewDeletion(highlightId);
      confirmed(room);
      return review;
    },
    async deleteDemoHighlight(
      highlightId: string,
      placement: DemoHighlightPlacement,
      revision: number,
      highlight: DemoHighlight,
    ) {
      const room = prepare(),
        operation = await room.demoHighlights.delete(
          highlightId,
          placement,
          revision,
          highlight,
        );
      confirmed(room);
      room.history.confirmDemoHighlight(operation);
      return operation.highlightId;
    },
    checkDemoHighlight: () => getRoom()?.demoHighlights.check(),
    dismissDemoHighlight: () => getRoom()?.demoHighlights.dismissError(),
    reviewDemoHighlight: () => getRoom()?.demoHighlights.dismissError(),
  };
}
