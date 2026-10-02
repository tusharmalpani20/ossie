import * as Y from "yjs";
import type { DocumentDraft } from "./draft-types";
import { draftId, invalidDraft, materializeDraft } from "./draft-validation";
import { DocumentMoveConflict } from "./document-ordering";

/** Exact neighbors, with the moving Section excluded from the destination gap. */
export type DocumentSectionPlacement = {
  previousSectionId: string | null;
  nextSectionId: string | null;
};
export type DocumentSectionMove = {
  sectionId: string;
  source: DocumentSectionPlacement;
  destination: DocumentSectionPlacement;
};
export function validateDocumentSectionPlacement(value: DocumentSectionPlacement): DocumentSectionPlacement {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== 2
    || Object.keys(value).some(key => !["previousSectionId", "nextSectionId"].includes(key))) return invalidDraft();
  return {
    previousSectionId: value.previousSectionId === null ? null : draftId(value.previousSectionId),
    nextSectionId: value.nextSectionId === null ? null : draftId(value.nextSectionId),
  };
}
function same(a: DocumentSectionPlacement, b: DocumentSectionPlacement) {
  return a.previousSectionId === b.previousSectionId && a.nextSectionId === b.nextSectionId;
}
export function documentSectionPlacement(draft: DocumentDraft, sectionId: string): DocumentSectionPlacement {
  draftId(sectionId);
  if (draft.kind !== "document") return invalidDraft();
  const index = draft.sections.findIndex(section => section.id === sectionId);
  if (index < 0) throw new DocumentMoveConflict("This Section is no longer available. Review the current Document.");
  return {previousSectionId: draft.sections[index - 1]?.id ?? null, nextSectionId: draft.sections[index + 1]?.id ?? null};
}

/** Server scratch only: change the Section ID order without replacing nested nodes. */
export function moveDocumentSection(doc: Y.Doc, proposal: DocumentSectionMove, origin: object) {
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)
    || Object.keys(proposal).length !== 3
    || Object.keys(proposal).some(key => !["sectionId", "source", "destination"].includes(key))
    || !origin || typeof origin !== "object") return invalidDraft();
  const sectionId = draftId(proposal.sectionId), source = validateDocumentSectionPlacement(proposal.source), destination = validateDocumentSectionPlacement(proposal.destination);
  const draft = materializeDraft(doc);
  if (draft.kind !== "document") return invalidDraft();
  const before = documentSectionPlacement(draft, sectionId);
  const conflict = () => new DocumentMoveConflict("The Section order changed. Review its current position and choose a destination again.");
  if (!same(before, source)) throw conflict();
  const ids = draft.sections.filter(section => section.id !== sectionId).map(section => section.id);
  const index = destination.nextSectionId === null ? ids.length : ids.indexOf(destination.nextSectionId);
  if (index < 0 || (ids[index - 1] ?? null) !== destination.previousSectionId
    || (ids[index] ?? null) !== destination.nextSectionId) throw conflict();
  if (same(before, destination)) throw new DocumentMoveConflict("The Section is already at that position. Choose another destination.");
  const fromIndex = draft.sections.findIndex(section => section.id === sectionId);
  const order = doc.getMap<unknown>("draft").get("sectionOrder") as Y.Array<string>;
  // Child blockOrder and nested maps stay intact, including concurrent prose.
  doc.transact(() => {order.delete(fromIndex, 1); order.insert(index, [sectionId]);}, origin);
  return {before, after: destination, fromPosition: fromIndex + 1, toPosition: index + 1};
}
