import type { DocumentBlockDuplicateSource } from './document-block-duplication';
import type { DocumentDraft } from './draft-types';
import type { DocumentHistoryContext } from './document-history';
import { draftId, invalidDraft } from './draft-validation';
import { validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import { normalizeDocumentStepTitle } from './document-step-lifecycle';
export type DocumentStepProposal = {
    generation: number;
    action: 'create' | 'duplicate' | 'delete' | 'remove' | 'restore';
    stepId: string | null;
    title: string | null;
    placement: DocumentBlockPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DocumentStepOperation = {
    operationId: string;
    action: DocumentStepProposal['action'];
    stepId: string;
    placement: DocumentBlockPlacement;
    stepDigest: string;
    sourceOperationId: string | null;
    /** Present only on the original duplicate receipt, never an inverse. */
    duplicateSource?: DocumentBlockDuplicateSource;
    generation: number;
    revision: number;
};
export type DocumentStepStatus = {
    operation: DocumentStepOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentStepOutcome = Omit<DocumentStepStatus, 'operation'> & {
    operation: DocumentStepOperation;
    recovered: boolean;
};
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDocumentStepProposal(value: DocumentStepProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'stepId', 'title', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDocumentBlockPlacement(value.placement);
    if (value.action === 'create' && value.stepId === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, stepId: null, title: normalizeDocumentStepTitle(value.title), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'delete' || value.action === 'duplicate') && value.title === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, stepId: draftId(value.stepId), title: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.title === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, stepId: draftId(value.stepId), title: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
