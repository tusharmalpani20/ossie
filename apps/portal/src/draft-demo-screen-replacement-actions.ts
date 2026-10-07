import type {
  ActorDraftUndo,
  DemoScreen,
  DemoScreenReplacementOperation,
  DemoScreenReplacementProposal,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoScreenReplacementController } from "./draft-demo-screen-replacement-controller";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: {
    busy: boolean;
    confirmDemoScreenReplacement(
      operation: DemoScreenReplacementOperation,
    ): void;
  };
  demoScreenReplacements: DraftDemoScreenReplacementController;
};
/** Selection and actor history may only follow a confirmed result in the same room. */
export function createDraftDemoScreenReplacementActions(
  getRoom: () => Room | null,
) {
  function prepare() {
    const room = getRoom();
    if (
      !room ||
      room.denied ||
      room.stale ||
      room.history.busy ||
      draftActionsUnresolved(room) ||
      room.demoScreenReplacements.view.pending ||
      room.demoScreenReplacements.view.unknown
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
    async reviewDemoScreenReplacement(screenId: string) {
      const room = prepare(),
        review = await room.demoScreenReplacements.review(screenId);
      confirmed(room);
      return review;
    },
    async replaceDemoScreenImage(
      screenId: string,
      screen: DemoScreen,
      replacement: NonNullable<DemoScreenReplacementProposal["replacement"]>,
      revision: number,
      dimensions: { width: number; height: number },
    ) {
      if ("cardKind" in screen) throw new Error("Cards do not have screenshots to replace.");
      const room = prepare(),
        operation = await room.demoScreenReplacements.replace(
          screenId,
          screen,
          replacement,
          revision,
          dimensions,
        );
      confirmed(room);
      room.history.confirmDemoScreenReplacement(operation);
      return operation.screenId;
    },
    checkDemoScreenReplacement: () => getRoom()?.demoScreenReplacements.check(),
    dismissDemoScreenReplacement: () =>
      getRoom()?.demoScreenReplacements.dismissError(),
  };
}
