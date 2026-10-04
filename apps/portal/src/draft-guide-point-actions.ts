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
  sourceImage: string;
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
  const screens = room.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;
  const owner = [...screens].find(([, screen]) =>
    (screen.get('overlayOrder') as Y.Array<string>).toArray().includes(id));
  if (!owner) throw Error('The Guide position needs fresh review.');
  // Replacement/Undo can return equal values with different source ownership.
  // Freeze that context so an older numeric proposal requires fresh review.
  const sourceImage = JSON.stringify({
    screenId: owner[0], map: copiedId(owner[1]._item?.id),
    fields: ['assetId', 'width', 'height', 'fit'].map(key => ({
      key, value: owner[1].get(key), item: copiedId(owner[1]._map.get(key)?.id),
    })),
    // An absent crop may still retain ownership after a peer clears it.
    crop: { present: owner[1].has('crop'), value: owner[1].get('crop'),
      item: owner[1]._map.get('crop') ? copiedId(owner[1]._map.get('crop')!.id) : null },
  });
  return {
    guideId: id,
    generation: room.content.generation,
    point: { x: point.get("x")!, y: point.get("y")! },
    items: {
      x: copiedId(point._map.get("x")?.id),
      y: copiedId(point._map.get("y")?.id),
    },
    pointId: copiedId(point._item?.id),
    sourceImage,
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
        review.sourceImage !== current.sourceImage ||
        !sameId(review.pointId, current.pointId) ||
        !sameId(review.items?.x, current.items.x) ||
        !sameId(review.items?.y, current.items.y) ||
        review.point?.x !== current.point.x ||
        review.point?.y !== current.point.y
      )
        throw Error(
          "The Guide position or screenshot changed. Review its current position before applying.",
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
