import type {
  ActorDraftUndo,
  DemoCtaInput,
  DemoCta,
  DemoCtaPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoCtaController } from "./draft-demo-cta-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoCtas: DraftDemoCtaController;
};
/** Confirm creation or deletion only into the same current room's actor chronology. */
export function createDraftDemoCtaActions(getRoom: () => Room | null) {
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
    async reviewDemoCtaInsertion(placement: DemoCtaPlacement) {
      const room = prepare(),
        review = await room.demoCtas.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoCta(
      input: DemoCtaInput,
      placement: DemoCtaPlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoCtas.create(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoCta(operation);
      return operation.ctaId;
    },
    async reviewDemoCtaDeletion(ctaId: string) {
      const room = prepare(),
        review = await room.demoCtas.reviewDeletion(ctaId);
      confirmed(room);
      return review;
    },
    async deleteDemoCta(
      ctaId: string,
      placement: DemoCtaPlacement,
      revision: number,
      cta: DemoCta,
    ) {
      const room = prepare(),
        operation = await room.demoCtas.delete(
          ctaId,
          placement,
          revision,
          cta,
        );
      confirmed(room);
      room.history.confirmDemoCta(operation);
      return operation.ctaId;
    },
    checkDemoCta: () => getRoom()?.demoCtas.check(),
    dismissDemoCta: () => getRoom()?.demoCtas.dismissError(),
    reviewDemoCta: () => getRoom()?.demoCtas.dismissError(),
  };
}
