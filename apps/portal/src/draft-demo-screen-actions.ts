import type {
  ActorDraftUndo,
  DemoScreen,
  DemoScreenInput,
  DemoCardInput,
  DemoScreenPlacement,
} from "@ossie/shared";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftDemoScreenController } from "./draft-demo-screen-controller";
import type { DraftSessionHistory } from "./draft-session-history";
type Room = DraftActionControllers & {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  demoScreens: DraftDemoScreenController;
};
/** Screen changes and their confirmed selection belong only to the same live room. */
export function createDraftDemoScreenActions(getRoom: () => Room | null) {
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
    async reviewDemoScreenInsertion(placement: DemoScreenPlacement) {
      const room = prepare(),
        review = await room.demoScreens.review(placement);
      confirmed(room);
      return review;
    },
    async createDemoScreen(
      input: DemoScreenInput,
      placement: DemoScreenPlacement,
      revision: number,
      dimensions: { width: number; height: number },
    ) {
      const room = prepare(),
        operation = await room.demoScreens.create(
          input,
          placement,
          revision,
          dimensions,
        );
      confirmed(room);
      room.history.confirmDemoScreen(operation);
      return operation.screenId;
    },
    async createDemoCard(input: DemoCardInput, placement: DemoScreenPlacement, revision: number) {
      const room = prepare(), operation = await room.demoScreens.createCard(input, placement, revision);
      confirmed(room);
      room.history.confirmDemoScreen(operation);
      return operation.screenId;
    },
    async reviewDemoScreenDuplication(screenId: string, placement: DemoScreenPlacement) {
      const room = prepare(), review = await room.demoScreens.review(placement);
      confirmed(room);
      const screen = review.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId);
      if (!screen) throw new Error("The source Screen is unavailable. Review the current Draft.");
      return { ...structuredClone(review), screen: structuredClone(screen) };
    },
    async duplicateDemoScreen(screenId: string, placement: DemoScreenPlacement, revision: number, screen: DemoScreen) {
      const room = prepare(), operation = await room.demoScreens.duplicate(screenId, placement, revision, screen);
      confirmed(room);
      room.history.confirmDemoScreen(operation);
      return operation.screenId;
    },
    async reviewDemoScreenDeletion(screenId: string) {
      const room = prepare(), review = await room.demoScreens.reviewDeletion(screenId);
      confirmed(room);
      return review;
    },
    async deleteDemoScreen(screenId: string, placement: DemoScreenPlacement, revision: number, screen: DemoScreen) {
      const room = prepare(), operation = await room.demoScreens.delete(screenId, placement, revision, screen);
      confirmed(room);
      room.history.confirmDemoScreen(operation);
      return operation.screenId;
    },
    checkDemoScreen: () => getRoom()?.demoScreens.check(),
    dismissDemoScreen: () => getRoom()?.demoScreens.dismissError(),
    reviewDemoScreen: () => getRoom()?.demoScreens.dismissError(),
  };
}
