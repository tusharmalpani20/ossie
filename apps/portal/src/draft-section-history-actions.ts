import * as Y from "yjs";
import { decodeDraft, documentSectionRecords, type DocumentSectionMove } from "@ossie/shared";
import type { DraftSectionController } from "./draft-section-controller";
import type { DraftModernSectionController } from "./draft-modern-section-controller";
import type { HistoryDirection, SectionLifecycleHistory } from "./draft-session-history";

type SectionHistoryRoom = {
  doc: Y.Doc; sectionMoves: DraftSectionController; sectionCreations: DraftModernSectionController;
  sectionProposal: string; sectionCreationProposal: string;
};
/** Keep Section history's named proposal and cleanup together across forward and inverse moves. */
export function createDraftSectionHistoryActions(
  cleared: (current: SectionHistoryRoom, field: "sectionProposal" | "sectionCreationProposal") => void,
) {
  async function submitSection(
    current: SectionHistoryRoom,
    move: DocumentSectionMove,
    expectedMoveOperationId: string | null = null,
  ) {
    const draft = decodeDraft(Y.encodeStateAsUpdate(current.doc));
    if (draft.kind !== "document")
      throw new Error("Section moves require a Document.");
    const title = (id: string | null) =>
      draft.sections.find((section) => section.id === id)?.title ??
      "the reviewed Section";
    const gap =
      move.destination.previousSectionId === null
        ? "at the start"
        : `after “${title(move.destination.previousSectionId)}”`;
    current.sectionProposal = `Proposed move for Section “${title(move.sectionId)}”: ${gap}${move.destination.nextSectionId === null ? ", at the end" : `, before “${title(move.destination.nextSectionId)}”`}.`;
    try {
      return await current.sectionMoves.move(move, expectedMoveOperationId);
    } finally {
      current.sectionProposal = "";
      cleared(current, "sectionProposal");
    }
  }
  async function inverseSection(
    current: SectionHistoryRoom,
    entry: SectionLifecycleHistory,
    direction: HistoryDirection,
    latest: string,
  ) {
    const records = documentSectionRecords(current.doc);
    const name = (id: string | null) =>
      records.find((section) => section.id === id)?.title ??
      "the reviewed Section";
    current.sectionCreationProposal = `Proposed ${(direction === "undo") !== (entry.action === "delete") ? "removal" : "restoration"} of your retained Section “${name(entry.sectionId)}” ${entry.placement.previousSectionId ? `after “${name(entry.placement.previousSectionId)}”` : "at the start"}${entry.placement.nextSectionId ? `, before “${name(entry.placement.nextSectionId)}”` : ", at the end"}.`;
    try {
      return await current.sectionCreations.inverse(entry, direction, latest);
    } finally {
      current.sectionCreationProposal = "";
      cleared(current, "sectionCreationProposal");
    }
  }
  return { submitSection, inverseSection };
}
