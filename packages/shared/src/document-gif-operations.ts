import type { DocumentBlockDuplicateSource } from './document-block-duplication';
import type { DocumentDraft, DocumentGifInput } from './draft-types';
import type { DocumentHistoryContext } from './document-history';
import { draftId, invalidDraft, validateDocumentGifInput } from './draft-validation';
import { validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
export type DocumentGifProposal = {
    generation: number;
    action: 'create' | 'duplicate' | 'delete' | 'remove' | 'restore';
    gifId: string | null;
    gif: DocumentGifInput | null;
    placement: DocumentBlockPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DocumentGifOperation = {
    operationId: string;
    action: DocumentGifProposal['action'];
    gifId: string;
    placement: DocumentBlockPlacement;
    gifDigest: string;
    sourceOperationId: string | null;
    /** Present only on the original duplicate receipt, never an inverse. */
    duplicateSource?: DocumentBlockDuplicateSource;
    generation: number;
    revision: number;
};
export type DocumentGifStatus = {
    operation: DocumentGifOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentGifOutcome = Omit<DocumentGifStatus, 'operation'> & {
    operation: DocumentGifOperation;
    recovered: boolean;
};
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDocumentGifProposal(value: DocumentGifProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'gifId', 'gif', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDocumentBlockPlacement(value.placement);
    if (value.action === 'create' && value.gifId === null && value.gif !== null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, gifId: null, gif: validateDocumentGifInput(value.gif), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'delete' || value.action === 'duplicate') && value.gif === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, gifId: draftId(value.gifId), gif: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.expectedRevision === null && value.gif === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, gifId: draftId(value.gifId), gif: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
