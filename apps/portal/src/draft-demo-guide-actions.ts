import type {
  ActorDraftUndo,
  DemoGuideInput,
  DemoGuide,
  DemoGuidePlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoGuideController } from "./draft-demo-guide-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoGuides: DraftDemoGuideController;
};
/** Confirm creation or deletion only into the same current room's actor chronology. */
export function createDraftDemoGuideActions(getRoom: () => Room | null) {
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
    async reviewDemoGuideInsertion(placement: DemoGuidePlacement) {
      const room = prepare(),
        review = await room.demoGuides.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoGuide(
      input: DemoGuideInput,
      placement: DemoGuidePlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoGuides.create(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoGuide(operation);
      return operation.guideId;
    },
    async reviewDemoGuideDeletion(guideId: string) {
      const room = prepare(),
        review = await room.demoGuides.reviewDeletion(guideId);
      confirmed(room);
      return review;
    },
    async deleteDemoGuide(
      guideId: string,
      placement: DemoGuidePlacement,
      revision: number,
      guide: DemoGuide,
    ) {
      const room = prepare(),
        operation = await room.demoGuides.delete(
          guideId,
          placement,
          revision,
          guide,
        );
      confirmed(room);
      room.history.confirmDemoGuide(operation);
      return operation.guideId;
    },
    checkDemoGuide: () => getRoom()?.demoGuides.check(),
    dismissDemoGuide: () => getRoom()?.demoGuides.dismissError(),
    reviewDemoGuide: () => getRoom()?.demoGuides.dismissError(),
  };
}
