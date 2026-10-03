import {
  getDraftGuidePoint,
  editDraftGuidePoint,
  type ActorDraftUndo,
  type DemoGuidePoint,
} from "@ossie/shared";
import type * as Y from "yjs";
import {
  draftActionsUnresolved,
  type DraftActionControllers,
} from "./draft-actions-state";
import type { DraftSessionHistory } from "./draft-session-history";
export type DraftPointItemId = { client: number; clock: number };
export type DraftGuidePointReview = {
  guideId: string;
  generation: number;
  point: DemoGuidePoint;
  items: { x: DraftPointItemId; y: DraftPointItemId };
  pointId: DraftPointItemId;
};
type Room = DraftActionControllers & {
  content: { generation: number };
  doc: Y.Doc;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  denied: boolean;
  stale: boolean;
};
function copiedId(id: DraftPointItemId | undefined): DraftPointItemId {
  if (!id) throw Error("The Guide position needs fresh review.");
  return { client: id.client, clock: id.clock };
}
function snapshot(room: Room, id: string): DraftGuidePointReview {
  const point = getDraftGuidePoint(room.doc, id);
  return {
    guideId: id,
    generation: room.content.generation,
    point: { x: point.get("x")!, y: point.get("y")! },
    items: {
      x: copiedId(point._map.get("x")?.id),
      y: copiedId(point._map.get("y")?.id),
    },
    pointId: copiedId(point._item?.id),
  };
}
function sameId(a: DraftPointItemId, b: DraftPointItemId) {
  return a?.client === b?.client && a?.clock === b?.clock;
}
/** Native point writes share label offline autosave and the full structural overlap boundary. */
export function createDraftGuidePointActions(getRoom: () => Room | null) {
  function ready() {
    const room = getRoom();
    if (
      !room ||
      room.denied ||
      room.stale ||
      room.history.busy ||
      draftActionsUnresolved(room)
    )
      throw Error(
        "Resolve the current Draft action before changing a Guide position.",
      );
    return room;
  }
  return {
    getGuidePointReview(id: string): DraftGuidePointReview | null {
      try {
        return snapshot(ready(), id);
      } catch {
        return null;
      }
    },
    applyGuidePoint(
      id: string,
      review: DraftGuidePointReview,
      next: DemoGuidePoint,
    ): boolean {
      const room = ready(),
        current = snapshot(room, id);
      if (
        !review ||
        review.guideId !== id ||
        review.generation !== current.generation ||
        !sameId(review.pointId, current.pointId) ||
        !sameId(review.items?.x, current.items.x) ||
        !sameId(review.items?.y, current.items.y) ||
        review.point?.x !== current.point.x ||
        review.point?.y !== current.point.y
      )
        throw Error(
          "The Guide position changed. Review its current position before applying.",
        );
      room.undo.stopCapturing();
      try {
        editDraftGuidePoint(room.doc, id, { ...next }, room.undo.origin);
        return true;
      } finally {
        room.undo.stopCapturing();
      }
    },
  };
}
