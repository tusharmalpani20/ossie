import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import type { DocumentAnnotationBaseline } from "./document-annotations";
import { draftId, invalidDraft } from "./draft-validation";
export type DocumentAnnotationSaveHistory = {
    before: DocumentAnnotationBaseline;
    after: DocumentAnnotationBaseline;
};
export type DocumentAnnotationHistoryProposal = {
    generation: number;
    stepId: string;
    assetId: string;
    sourceOperationId: string;
    action: "undo" | "redo";
    expectedOperationId: string;
};
export type DocumentAnnotationHistoryOperation = {
    operationId: string;
    stepId: string;
    assetId: string;
    sourceOperationId: string;
    action: "undo" | "redo";
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
};
export type DocumentAnnotationHistoryStatus = {
    operation: DocumentAnnotationHistoryOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentAnnotationHistoryOutcome = Omit<DocumentAnnotationHistoryStatus, "operation"> & {
    operation: DocumentAnnotationHistoryOperation;
    recovered: boolean;
};
function uuid(value: unknown): string {
    if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalAnnotationHistoryProposal(value: DocumentAnnotationHistoryProposal & {
    contentId: string;
}): string {
    const keys = ["contentId", "generation", "stepId", "assetId", "sourceOperationId", "action", "expectedOperationId"];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000 || value.action !== "undo" && value.action !== "redo")
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation, stepId: draftId(value.stepId), assetId: draftId(value.assetId), sourceOperationId: uuid(value.sourceOperationId), action: value.action, expectedOperationId: uuid(value.expectedOperationId) });
}
