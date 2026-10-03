import type { DraftGifController } from "./draft-gif-controller";
import type { ActorDraftUndo, DocumentGifInput, DocumentStep, DocumentText, DocumentCallout, DocumentBlockPlacement, DocumentSectionPlacement } from "@ossie/shared";
import type { DraftSessionHistory } from "./draft-session-history";
import type { DraftTextController } from "./draft-text-controller";
import type { DraftCalloutController } from "./draft-callout-controller";
import type { DraftDividerController } from "./draft-divider-controller";
import type { DraftHeaderController } from "./draft-header-controller";
import type { DraftStepController } from "./draft-step-controller";
import type { DraftModernSectionController } from "./draft-modern-section-controller";
import type { StructureView } from "./draft-structure-controller";

type Controller = { view: StructureView };
type CreationRoom = {
  denied: boolean;
  stale: boolean;
  undo: ActorDraftUndo;
  history: DraftSessionHistory;
  texts: DraftTextController;
  steps: DraftStepController;
  headers: DraftHeaderController;
  dividers: DraftDividerController;
  gifs: DraftGifController;
  callouts: DraftCalloutController;
  sectionCreations: DraftModernSectionController;
  moves: Controller;
  sectionMoves: Controller;
  annotations: Controller;
  replacements: Controller;
  removals: Controller;
  attachments: Controller;
  redactions: Controller;
};

/** Creation commands share the live-room preparation and confirmed selection boundary. */
export function createDraftCreationActions(getRoom: () => CreationRoom | null) {
  function prepare() {
    const room = getRoom();
    if (!room || room.denied || room.stale || room.history.busy || [
      room.gifs, room.texts, room.steps, room.headers, room.dividers, room.callouts, room.sectionCreations, room.moves, room.sectionMoves,
      room.annotations, room.replacements, room.removals, room.attachments, room.redactions,
    ].some(controller => controller.view.pending || controller.view.unknown))
      throw new Error("Resolve the current Draft action first.");
    room.undo.stopCapturing();
    return room;
  }
  function confirmed(room: CreationRoom) {
    if (getRoom() !== room || room.denied || room.stale)
      throw new Error("The Draft changed. Reopen its current generation before continuing.");
  }
  return {
    async insertText(placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.texts.create(placement);
      confirmed(room);
      room.history.confirmText(result);
      return result.blockId;
    },
    async reviewTextDeletion(blockId: string) {
      const room = prepare();
      const result = await room.texts.reviewDeletion(blockId);
      confirmed(room);
      return result;
    },
    async deleteText(blockId: string, placement: DocumentBlockPlacement, revision: number, body: DocumentText["body"]) {
      const room = prepare();
      const result = await room.texts.delete(blockId, placement, revision, body);
      confirmed(room);
      room.history.confirmText(result);
      return result.blockId;
    },
    async createSection(title: string, placement: DocumentSectionPlacement) {
      const room = prepare();
      const result = await room.sectionCreations.create(title, placement);
      confirmed(room);
      room.history.confirmSectionLifecycle(result);
      return result.sectionId;
    },
    async reviewSectionDeletion(sectionId: string) {
      const room = prepare();
      const review = await room.sectionCreations.reviewDeletion(sectionId);
      confirmed(room);
      return review;
    },
    async deleteSection(sectionId: string, placement: DocumentSectionPlacement, revision: number, section: import("@ossie/shared").DocumentSection) {
      const room = prepare();
      const result = await room.sectionCreations.delete(sectionId, placement, revision, section);
      confirmed(room);
      room.history.confirmSectionLifecycle(result);
      return result.sectionId;
    },
    async createCallout(type: "tip" | "alert", placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.callouts.create(type, placement);
      confirmed(room);
      room.history.confirmCallout(result);
      return result.blockId;
    },
    async reviewCalloutDeletion(blockId: string) {
      const room = prepare();
      const review = await room.callouts.reviewDeletion(blockId);
      confirmed(room);
      return review;
    },
    async deleteCallout(blockId: string, type: "tip" | "alert", placement: DocumentBlockPlacement, expectedRevision: number, reviewedBody: DocumentCallout["body"]) {
      const room = prepare();
      const result = await room.callouts.delete(blockId, type, placement, expectedRevision, reviewedBody);
      confirmed(room);
      room.history.confirmCallout(result);
      return result.blockId;
    },
    async createGif(gif: DocumentGifInput, placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.gifs.create(gif, placement);
      confirmed(room);
      room.history.confirmGif(result);
      return result.gifId;
    },
    async reviewGifDeletion(gifId: string) {
      const room = prepare();
      const review = await room.gifs.reviewDeletion(gifId);
      confirmed(room);
      return review;
    },
    async deleteGif(gifId: string, placement: DocumentBlockPlacement, expectedRevision: number, reviewedGif: DocumentGifInput) {
      const room = prepare();
      const result = await room.gifs.delete(gifId, placement, expectedRevision, reviewedGif);
      confirmed(room);
      room.history.confirmGif(result);
      return result.gifId;
    },
    async createDivider(placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.dividers.create(placement);
      confirmed(room);
      room.history.confirmDivider(result);
      return result.dividerId;
    },
    async reviewDividerDeletion(dividerId: string) {
      const room = prepare();
      const review = await room.dividers.reviewDeletion(dividerId);
      confirmed(room);
      return review;
    },
    async deleteDivider(dividerId: string, placement: DocumentBlockPlacement, expectedRevision: number) {
      const room = prepare();
      const result = await room.dividers.delete(dividerId, placement, expectedRevision);
      confirmed(room);
      room.history.confirmDivider(result);
      return result.dividerId;
    },
    async reviewHeaderDeletion(headerId: string) {
      const room = prepare();
      const review = await room.headers.reviewDeletion(headerId);
      confirmed(room);
      return review;
    },
    async deleteHeader(headerId: string, placement: DocumentBlockPlacement, expectedRevision: number, reviewedTitle: string) {
      const room = prepare();
      const result = await room.headers.delete(headerId, placement, expectedRevision, reviewedTitle);
      confirmed(room);
      room.history.confirmHeader(result);
      return result.headerId;
    },
    async createHeader(title: string, placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.headers.create(title, placement);
      confirmed(room);
      room.history.confirmHeader(result);
      return result.headerId;
    },
    async reviewStepDeletion(stepId: string) {
      const room = prepare();
      const result = await room.steps.reviewDeletion(stepId);
      confirmed(room);
      return result;
    },
    async deleteStep(stepId: string, placement: DocumentBlockPlacement, revision: number, step: DocumentStep) {
      const room = prepare();
      const result = await room.steps.delete(stepId, placement, revision, step);
      confirmed(room);
      room.history.confirmStep(result);
      return result.stepId;
    },
    async createStep(title: string, placement: DocumentBlockPlacement) {
      const room = prepare();
      const result = await room.steps.create(title, placement);
      confirmed(room);
      room.history.confirmStep(result);
      return result.stepId;
    },
  };
}
