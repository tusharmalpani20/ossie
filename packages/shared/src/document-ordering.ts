import * as Y from "yjs";
import type { DocumentDraft } from "./draft-types";
import { draftId, invalidDraft, materializeDraft } from "./draft-validation";

/** Neighbors describe an exact gap, with the moving block excluded. */
export type DocumentBlockPlacement = {
  sectionId: string;
  previousBlockId: string | null;
  nextBlockId: string | null;
};
export type DocumentBlockMove = {
  blockId: string;
  source: DocumentBlockPlacement;
  destination: DocumentBlockPlacement;
};
export class DocumentMoveConflict extends Error {
  constructor(message = "The block order changed. Review its current position and choose a destination again.") {
    super(message); this.name = "DocumentMoveConflict";
  }
}
export function validateDocumentBlockPlacement(value: DocumentBlockPlacement): DocumentBlockPlacement {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== 3
    || Object.keys(value).some(key => !["sectionId", "previousBlockId", "nextBlockId"].includes(key))) return invalidDraft();
  return {
    sectionId: draftId(value.sectionId),
    previousBlockId: value.previousBlockId === null ? null : draftId(value.previousBlockId),
    nextBlockId: value.nextBlockId === null ? null : draftId(value.nextBlockId),
  };
}
function same(left: DocumentBlockPlacement, right: DocumentBlockPlacement) {
  return left.sectionId === right.sectionId && left.previousBlockId === right.previousBlockId && left.nextBlockId === right.nextBlockId;
}
export function documentBlockPlacement(draft: DocumentDraft, blockId: string): DocumentBlockPlacement {
  draftId(blockId);
  if (draft.kind !== "document") return invalidDraft();
  for (const section of draft.sections) {
    const index = section.blocks.findIndex(block => block.id === blockId);
    if (index >= 0) return {
      sectionId: section.id,
      previousBlockId: section.blocks[index - 1]?.id ?? null,
      nextBlockId: section.blocks[index + 1]?.id ?? null,
    };
  }
  throw new DocumentMoveConflict("This block is no longer available. Review the current Document.");
}

/** Server scratch use only: scalar-array moves must never be concurrent client proposals. */
export function moveDocumentBlock(doc: Y.Doc, proposal: DocumentBlockMove, origin: object) {
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)
    || Object.keys(proposal).length !== 3
    || Object.keys(proposal).some(key => !["blockId", "source", "destination"].includes(key))
    || !origin || typeof origin !== "object") return invalidDraft();
  const blockId = draftId(proposal.blockId), source = validateDocumentBlockPlacement(proposal.source), destination = validateDocumentBlockPlacement(proposal.destination);
  const draft = materializeDraft(doc);
  if (draft.kind !== "document") return invalidDraft();
  const before = documentBlockPlacement(draft, blockId);
  if (!same(before, source)) throw new DocumentMoveConflict();
  const from = draft.sections.find(section => section.id === before.sectionId)!;
  const to = draft.sections.find(section => section.id === destination.sectionId);
  if (!to) throw new DocumentMoveConflict("The destination section is no longer available. Choose another section.");
  const destinationIds = to.blocks.filter(block => block.id !== blockId).map(block => block.id);
  const index = destination.nextBlockId === null ? destinationIds.length : destinationIds.indexOf(destination.nextBlockId);
  if (index < 0 || (destinationIds[index - 1] ?? null) !== destination.previousBlockId
    || (destinationIds[index] ?? null) !== destination.nextBlockId) throw new DocumentMoveConflict();
  if (same(before, destination)) throw new DocumentMoveConflict("The block is already at that position. Choose another destination.");
  const sections = doc.getMap<unknown>("draft").get("sections") as Y.Map<Y.Map<unknown>>;
  const fromOrder = sections.get(from.id)!.get("blockOrder") as Y.Array<string>;
  const toOrder = sections.get(to.id)!.get("blockOrder") as Y.Array<string>;
  const fromIndex = from.blocks.findIndex(block => block.id === blockId);
  // Only membership arrays change. Replacing a nested map/fragment would sever
  // body bindings, selection pointers and peer text histories.
  doc.transact(() => {
    fromOrder.delete(fromIndex, 1);
    toOrder.insert(index, [blockId]);
  }, origin);
  return { before, after: destination, fromPosition: fromIndex + 1, toPosition: index + 1 };
}
