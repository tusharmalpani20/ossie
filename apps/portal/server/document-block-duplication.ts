import * as Y from 'yjs';
import { createId, duplicateDocumentBlock, DocumentMoveConflict, decodeDraft,
  type DocumentBlock, type DocumentBlockPlacement } from '@ossie/shared';
import { ApiError } from './core';
import { extensionDigest } from './extension-protocol';

/** Called only on an authorized, revision-checked transaction scratch document. */
export function prepareDocumentBlockDuplicate(doc: Y.Doc, newId: string, sourceId: string, kind: DocumentBlock['type'], placement: DocumentBlockPlacement) {
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== 'document') throw new ApiError(409, 'Review the current Document before duplicating a block.');
  const source = draft.sections.flatMap(section => section.blocks).find(block => block.id === sourceId);
  if (!source || source.type !== kind) throw new ApiError(409, 'This source block is no longer available. Review the current Document.');
  const annotationIds = source.type === 'step' ? source.annotations.map(() => createId()) : [];
  const duplicateSource = { blockId: source.id, blockDigest: extensionDigest(JSON.stringify(source)), annotationIds };
  try {
    return { ...duplicateDocumentBlock(doc, newId, source.id, annotationIds, placement, {}), duplicateSource };
  } catch (reason) {
    if (reason instanceof DocumentMoveConflict) throw new ApiError(409, reason.message);
    throw new ApiError(422, 'This block copy exceeds a Draft limit or has an invalid destination.');
  }
}
