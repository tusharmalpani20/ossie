import type { ActorDraftUndo, DemoGuideDestination } from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoGuideDestinations: DraftDemoGuideDestinationController;
};
/** Only a confirmed semantic change in the same live room enters actor history. */
export function createDraftDemoGuideDestinationActions(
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
    async reviewDemoGuideDestination(guideId: string) {
      const room = prepare(),
        review = await room.demoGuideDestinations.review(guideId);
      confirmed(room);
      return review;
    },
    async changeDemoGuideDestination(
      guideId: string,
      before: DemoGuideDestination,
      after: DemoGuideDestination,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoGuideDestinations.change(
          guideId,
          before,
          after,
          revision,
        );
      confirmed(room);
      room.history.confirmDemoGuideDestination(operation);
      return operation.guideId;
    },
    checkDemoGuideDestination: () => getRoom()?.demoGuideDestinations.check(),
    dismissDemoGuideDestination: () =>
      getRoom()?.demoGuideDestinations.dismissError(),
    reviewDemoGuideDestinationError: () =>
      getRoom()?.demoGuideDestinations.dismissError(),
  };
}
