import { decodeDraft, validateDraftSourceUrl, type ActorDraftUndo } from "@ossie/shared";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { draftActionsUnresolved, type DraftActionControllers } from "./draft-actions-state";

type ItemId = { client: number; clock: number };
export type DraftStepSourceReview = {
  contentId: string;
  generation: number;
  stepId: string;
  value: string | null;
  identity: { map: ItemId; source: ItemId };
};
type Room = DraftActionControllers & {
  content: { id: string; generation: number };
  doc: Y.Doc;
  undo: ActorDraftUndo;
  history: { busy: boolean };
  provider: Pick<HocuspocusProvider, "unsyncedChanges" | "flushPendingUpdates">;
  nativeSourceReady: () => boolean;
  denied: boolean;
  stale: boolean;
};
const conflict = () => new Error("The Step source changed. Review its current source before applying.");
export const STEP_SOURCE_URL_ERROR = "Use an http:// or https:// link with at most 2,048 characters, without sign-in details, query parameters or fragments. You can also clear the link.";
function copiedId(id: ItemId | undefined): ItemId {
  if (!id) throw conflict();
  return { client: id.client, clock: id.clock };
}
function sameId(a: ItemId | undefined, b: ItemId) {
  return a?.client === b.client && a?.clock === b.clock;
}
function snapshot(room: Room, id: string): DraftStepSourceReview {
  const draft = decodeDraft(Y.encodeStateAsUpdate(room.doc));
  if (draft.kind !== "document" || !draft.sections.some(section => section.blocks.some(block => block.id === id && block.type === "step")))
    throw conflict();
  const step = (room.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!;
  return { contentId: room.content.id, generation: room.content.generation, stepId: id,
    value: step.get("sourceUrl") as string | null,
    identity: { map: copiedId(step._item?.id), source: copiedId(step._map.get("sourceUrl")?.id) } };
}

/** Scalar source Apply shares native history; even equal peer rewrites require fresh review. */
export function createDraftStepSourceActions(getRoom: () => Room | null) {
  return {
    getStepSource(id: string): DraftStepSourceReview | null {
      const room = getRoom();
      if (!room || room.denied || room.stale) return null;
      try { return snapshot(room, id); } catch { return null; }
    },
    editStepSource(review: DraftStepSourceReview, value: string | null): boolean {
      const room = getRoom();
      if (!room || room.denied || room.stale || room.history.busy || draftActionsUnresolved(room) ||
          !room.nativeSourceReady() || room.provider.unsyncedChanges !== 0) return false;
      if (!review) throw conflict();
      let current: DraftStepSourceReview;
      try { current = snapshot(room, review.stepId); } catch { throw conflict(); }
      if (review.contentId !== current.contentId || review.generation !== current.generation ||
          review.value !== current.value || !sameId(review.identity?.map, current.identity.map) ||
          !sameId(review.identity?.source, current.identity.source)) throw conflict();
      try { validateDraftSourceUrl(value); }
      catch { throw new Error(STEP_SOURCE_URL_ERROR); }
      // The shared actor command validates literal URL grammar and retained byte
      // budgets before mutation, and isolates the Apply from adjacent prose edits.
      room.undo.editStepSource(current.stepId, value);
      room.provider.flushPendingUpdates();
      return true;
    },
  };
}
