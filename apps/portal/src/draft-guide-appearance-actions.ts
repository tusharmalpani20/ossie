import {
  getDraftGuideAppearance,
  getDraftGuideAppearanceMap,
  editDraftGuideAppearance,
  type DemoGuideAppearance,
  type ActorDraftUndo,
} from "@ossie/shared";
import type * as Y from "yjs";
import { draftActionsUnresolved, type DraftActionControllers } from "./draft-actions-state";
import type { DraftSessionHistory } from "./draft-session-history";
type ItemId = { client: number; clock: number };
export type DraftGuideAppearanceReview = {
  guideId: string;
  generation: number;
  appearance: DemoGuideAppearance;
  guideMapId: ItemId;
  items: { placement: ItemId | null; pointerVisible: ItemId | null };
};
type Room = DraftActionControllers & {
  content: { generation: number };
  doc: Y.Doc;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  denied: boolean;
  stale: boolean;
};
function copiedId(id: ItemId | undefined): ItemId | null {
  return id ? { client: id.client, clock: id.clock } : null;
}
function sameId(a: ItemId | null, b: ItemId | null) {
  return a === null || b === null
    ? a === b
    : a?.client === b.client && a?.clock === b.clock;
}
function snapshot(room: Room, id: string): DraftGuideAppearanceReview {
  const map = getDraftGuideAppearanceMap(room.doc, id),
    guideMapId = copiedId(map._item?.id);
  if (!guideMapId) throw Error("The Guide appearance needs fresh review.");
  return {
    guideId: id,
    generation: room.content.generation,
    appearance: { ...getDraftGuideAppearance(room.doc, id) },
    guideMapId,
    items: {
      placement: copiedId(map._map.get("bubblePlacement")?.id),
      pointerVisible: copiedId(map._map.get("pointerVisible")?.id),
    },
  };
}
/** A copied per-field review lets independent peer changes survive one native Apply group. */
export function createDraftGuideAppearanceActions(getRoom: () => Room | null) {
  function ready() {
    const room = getRoom();
    if (!room || room.denied || room.stale || room.history.busy || draftActionsUnresolved(room))
      throw Error("Resolve the current Draft action before changing Guide appearance.");
    return room;
  }
  return {
    getGuideAppearanceReview(id: string): DraftGuideAppearanceReview | null {
      try { return snapshot(ready(), id); }
      catch { return null; }
    },
    applyGuideAppearance(id: string, review: DraftGuideAppearanceReview, next: DemoGuideAppearance): boolean {
      const room = ready(), current = snapshot(room, id);
      const stale = () => {
        throw Error("The Guide appearance changed. Review its current appearance before applying.");
      };
      if (!review || review.guideId !== id || review.generation !== current.generation ||
          !sameId(review.guideMapId, current.guideMapId) || !review.appearance || !review.items)
        stale();
      // Validate the complete proposal even when the user changed neither field.
      if (!next || Object.keys(next).length !== 2 || !Object.hasOwn(next, "placement") ||
          !Object.hasOwn(next, "pointerVisible") ||
          !["auto", "top", "right", "bottom", "left"].includes(next.placement) ||
          typeof next.pointerVisible !== "boolean")
        throw Error("Invalid Guide appearance.");
      const placement = next.placement !== review.appearance.placement,
        pointer = next.pointerVisible !== review.appearance.pointerVisible;
      if ((placement && (review.appearance.placement !== current.appearance.placement ||
            !sameId(review.items.placement, current.items.placement))) ||
          (pointer && (review.appearance.pointerVisible !== current.appearance.pointerVisible ||
            !sameId(review.items.pointerVisible, current.items.pointerVisible))))
        stale();
      room.undo.stopCapturing();
      try {
        return editDraftGuideAppearance(room.doc, id, {
          placement: placement ? next.placement : current.appearance.placement,
          pointerVisible: pointer ? next.pointerVisible : current.appearance.pointerVisible,
        }, room.undo.origin);
      } finally { room.undo.stopCapturing(); }
    },
  };
}
