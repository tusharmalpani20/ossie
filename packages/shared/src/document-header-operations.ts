import type { DocumentBlockDuplicateSource } from './document-block-duplication';
import type { DocumentDraft } from './draft-types';
import type { DocumentHistoryContext } from './document-history';
import { draftId, invalidDraft } from './draft-validation';
import { validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import { normalizeDocumentHeaderTitle } from './document-header-lifecycle';
export type DocumentHeaderProposal = {
    generation: number;
    action: 'create' | 'duplicate' | 'delete' | 'remove' | 'restore';
    headerId: string | null;
    title: string | null;
    placement: DocumentBlockPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DocumentHeaderOperation = {
    operationId: string;
    action: DocumentHeaderProposal['action'];
    headerId: string;
    placement: DocumentBlockPlacement;
    headerDigest: string;
    sourceOperationId: string | null;
    /** Present only on the original duplicate receipt, never an inverse. */
    duplicateSource?: DocumentBlockDuplicateSource;
    generation: number;
    revision: number;
};
export type DocumentHeaderStatus = {
    operation: DocumentHeaderOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentHeaderOutcome = Omit<DocumentHeaderStatus, 'operation'> & {
    operation: DocumentHeaderOperation;
    recovered: boolean;
};
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDocumentHeaderProposal(value: DocumentHeaderProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'headerId', 'title', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDocumentBlockPlacement(value.placement);
    if (value.action === 'create' && value.headerId === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, headerId: null, title: normalizeDocumentHeaderTitle(value.title), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'delete' || value.action === 'duplicate') && value.title === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, headerId: draftId(value.headerId), title: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.title === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, headerId: draftId(value.headerId), title: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
