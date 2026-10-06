import type { ActorDraftUndo, DemoCtaSave } from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoCtaSaveController } from "./draft-demo-cta-save-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoCtaSaves: DraftDemoCtaSaveController;
};
/** Only a confirmed semantic change in the same live room enters actor history. */
export function createDraftDemoCtaSaveActions(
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
    async reviewDemoCtaSave(ctaId: string) {
      const room = prepare(),
        review = await room.demoCtaSaves.review(ctaId);
      confirmed(room);
      return review;
    },
    async changeDemoCtaSave(
      ctaId: string,
      before: DemoCtaSave,
      after: DemoCtaSave,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoCtaSaves.change(
          ctaId,
          before,
          after,
          revision,
        );
      confirmed(room);
      room.history.confirmDemoCtaSave(operation);
      return operation.ctaId;
    },
    checkDemoCtaSave: () => getRoom()?.demoCtaSaves.check(),
    dismissDemoCtaSave: () =>
      getRoom()?.demoCtaSaves.dismissError(),
    reviewDemoCtaSaveError: () =>
      getRoom()?.demoCtaSaves.dismissError(),
  };
}
