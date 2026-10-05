import { documentBlockDuplicationGap, type DocumentBlockDuplicationReview } from "./document-block-duplication-review";
import { draftActionsUnresolved } from "./draft-actions-state";
import type { DraftDemoScreenController } from "./draft-demo-screen-controller";
import type { DraftGifController } from "./draft-gif-controller";
import type { ActorDraftUndo, DocumentBlock, DocumentGifInput, DocumentStep, DocumentText, DocumentCallout, DocumentBlockPlacement, DocumentSectionPlacement } from "@ossie/shared";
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
  demoScreens?: DraftDemoScreenController;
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
    if (!room || room.denied || room.stale || room.history.busy || draftActionsUnresolved(room))
      throw new Error("Resolve the current Draft action first.");
    room.undo.stopCapturing();
    return room;
  }
  function confirmed(room: CreationRoom) {
    if (getRoom() !== room || room.denied || room.stale)
      throw new Error("The Draft changed. Reopen its current generation before continuing.");
  }
  return {
    async reviewDocumentBlockDuplication(blockId: string, kind: DocumentBlock["type"], placement: DocumentBlockPlacement): Promise<DocumentBlockDuplicationReview> {
      const room = prepare();
      const controller = kind === "step" ? room.steps : kind === "header" ? room.headers : kind === "divider" ? room.dividers : kind === "gif" ? room.gifs : kind === "text" ? room.texts : room.callouts;
      const result = await controller.reviewDeletion(blockId);
      confirmed(room);
      const block = result.draft.sections.flatMap(section => section.blocks).find(block => block.id === blockId);
      const section = result.draft.sections.find(section => section.id === placement.sectionId);
      if (!block || block.type !== kind || !section) throw new Error("The source or destination Section changed. Review the current Document.");
      const index = placement.nextBlockId === null ? section.blocks.length : section.blocks.findIndex(block => block.id === placement.nextBlockId);
      if (index < 0 || JSON.stringify(documentBlockDuplicationGap(result.draft, section.id, index)) !== JSON.stringify(placement))
        throw new Error("The destination gap changed. Review the current source and position.");
      return structuredClone({ draft: result.draft, block, placement, revision: result.revision });
    },
    async duplicateDocumentBlock(review: DocumentBlockDuplicationReview): Promise<string> {
      const room = prepare(), { block, placement, revision } = structuredClone(review);
      switch (block.type) {
        case "step": { const result = await room.steps.duplicate(block, placement, revision); confirmed(room); room.history.confirmStep(result); return result.stepId; }
        case "text": { const result = await room.texts.duplicate(block, placement, revision); confirmed(room); room.history.confirmText(result); return result.blockId; }
        case "tip": case "alert": { const result = await room.callouts.duplicate(block, placement, revision); confirmed(room); room.history.confirmCallout(result); return result.blockId; }
        case "header": { const result = await room.headers.duplicate(block, placement, revision); confirmed(room); room.history.confirmHeader(result); return result.headerId; }
        case "divider": { const result = await room.dividers.duplicate(block, placement, revision); confirmed(room); room.history.confirmDivider(result); return result.dividerId; }
        case "gif": { const result = await room.gifs.duplicate(block, placement, revision); confirmed(room); room.history.confirmGif(result); return result.gifId; }
      }
    },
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
