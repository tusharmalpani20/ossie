import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { replacementState, canonicalReplacementState, type DocumentReplacementState } from "./document-replacements";
import { removalState, canonicalRemovalState, type DocumentRemovalState } from "./document-removals";
import { draftId, invalidDraft } from "./draft-validation";
export type DocumentAttachmentSaveHistory = {
    before: DocumentRemovalState;
    after: DocumentReplacementState;
};
export type DocumentAttachmentHistoryState = DocumentReplacementState | DocumentRemovalState;
export type DocumentAttachmentHistoryProposal = {
    generation: number;
    stepId: string;
    assetId: string | null;
    sourceOperationId: string;
    action: 'undo' | 'redo';
    expectedOperationId: string;
};
export type DocumentAttachmentHistoryOperation = {
    operationId: string;
    stepId: string;
    sourceAssetId: string | null;
    assetId: string | null;
    sourceOperationId: string;
    action: 'undo' | 'redo';
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
};
export type DocumentAttachmentHistoryStatus = {
    operation: DocumentAttachmentHistoryOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentAttachmentHistoryOutcome = Omit<DocumentAttachmentHistoryStatus, 'operation'> & {
    operation: DocumentAttachmentHistoryOperation;
    recovered: boolean;
};
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalAttachmentHistoryProposal(value: DocumentAttachmentHistoryProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'stepId', 'assetId', 'sourceOperationId', 'action', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000 || value.action !== 'undo' && value.action !== 'redo'
        || value.action === 'undo' && value.assetId === null || value.action === 'redo' && value.assetId !== null)
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation, stepId: draftId(value.stepId), assetId: value.assetId === null ? null : draftId(value.assetId), sourceOperationId: uuid(value.sourceOperationId), action: value.action, expectedOperationId: uuid(value.expectedOperationId) });
}
/** Explicit null is image absence, never an optional or purged screenshot identity. */
export function attachmentHistoryState(value: unknown): DocumentAttachmentHistoryState {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'assetId'))
        return invalidDraft();
    return (value as {
        assetId: unknown;
    }).assetId === null ? removalState(value) : replacementState(value);
}
export function canonicalAttachmentHistoryState(value: DocumentAttachmentHistoryState): string {
    const state = attachmentHistoryState(value);
    return state.assetId === null ? canonicalRemovalState(state) : canonicalReplacementState(state);
}
