import type {
  ActorDraftUndo,
  DemoScreen,
  DemoScreenPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoScreenMoveController } from "./draft-demo-screen-move-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoScreenMoves: DraftDemoScreenMoveController;
};
/** Screen moves and their confirmed selection belong only to the same live room. */
export function createDraftDemoScreenMoveActions(getRoom: () => Room | null) {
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
    async reviewDemoScreenMove(screenId: string, to: DemoScreenPlacement) {
      const room = prepare(),
        review = await room.demoScreenMoves.review(screenId, to);
      confirmed(room);
      return review;
    },
    async moveDemoScreen(
      screen: DemoScreen,
      from: DemoScreenPlacement,
      to: DemoScreenPlacement,
      revision: number,
    ) {
      const room = prepare(),
        operation = await room.demoScreenMoves.move(screen, from, to, revision);
      confirmed(room);
      room.history.confirmDemoScreenMove(operation);
      return operation.screenId;
    },
    checkDemoScreenMove: () => getRoom()?.demoScreenMoves.check(),
    dismissDemoScreenMove: () => getRoom()?.demoScreenMoves.dismissError(),
    reviewDemoScreenMoveError: () => getRoom()?.demoScreenMoves.dismissError(),
  };
}
