import type { DocumentBlockDuplicateSource } from './document-block-duplication';
import type { DocumentDraft } from './draft-types';
import type { DocumentHistoryContext } from './document-history';
import { draftId, invalidDraft } from './draft-validation';
import { validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import type { DocumentCallout } from './draft-types';
export type DocumentCalloutProposal = {
    generation: number;
    action: 'create' | 'duplicate' | 'delete' | 'remove' | 'restore';
    blockId: string | null;
    calloutType: DocumentCallout["type"];
    placement: DocumentBlockPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DocumentCalloutOperation = {
    operationId: string;
    action: DocumentCalloutProposal['action'];
    blockId: string;
    placement: DocumentBlockPlacement;
    calloutType: DocumentCallout["type"];
    blockDigest: string;
    sourceOperationId: string | null;
    /** Present only on the original duplicate receipt, never an inverse. */
    duplicateSource?: DocumentBlockDuplicateSource;
    generation: number;
    revision: number;
};
export type DocumentCalloutStatus = {
    operation: DocumentCalloutOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentCalloutOutcome = Omit<DocumentCalloutStatus, 'operation'> & {
    operation: DocumentCalloutOperation;
    recovered: boolean;
};
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDocumentCalloutProposal(value: DocumentCalloutProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'blockId', 'calloutType', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    if (value.calloutType !== "tip" && value.calloutType !== "alert")
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDocumentBlockPlacement(value.placement);
    if (value.action === 'create' && value.blockId === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, blockId: null, calloutType: value.calloutType, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'delete' || value.action === 'duplicate') && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, blockId: draftId(value.blockId), calloutType: value.calloutType, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, blockId: draftId(value.blockId), calloutType: value.calloutType, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
