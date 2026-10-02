import type { DocumentReplacementSaveHistory } from "./document-replacement-history";
import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { annotationBaseline, type DocumentAnnotationBaseline, type DocumentAnnotationStep } from "./document-annotations";
import { canonicalRedactionState } from "./document-redactions";
import { draftId, invalidDraft } from "./draft-validation";
export type DocumentReplacementState = DocumentAnnotationBaseline & { assetId: string };
export function replacementState(value: unknown): DocumentReplacementState {
    return JSON.parse(canonicalReplacementState(value as DocumentReplacementState)) as DocumentReplacementState;
}
export type DocumentReplacementReview = {
    content: DocumentHistoryContext;
    step: DocumentAnnotationStep;
    baselineDigest: string;
    replacement: {
        id: string;
        title: string;
        width: number;
        height: number;
        mimeType: string;
        altText: string;
    };
};
export type DocumentReplacementProposal = {
    generation: number;
    stepId: string;
    assetId: string;
    replacementAssetId: string;
    baselineDigest: string;
    altText: string;
    decorative: boolean;
    confirmation: true;
};
export type DocumentReplacementOperation = {
    operationId: string;
    stepId: string;
    sourceAssetId: string;
    assetId: string;
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
    history?: DocumentReplacementSaveHistory | null;
};
export type DocumentReplacementStatus = {
    operation: DocumentReplacementOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentReplacementOutcome = Omit<DocumentReplacementStatus, "operation"> & {
    operation: DocumentReplacementOperation;
    recovered: boolean;
};
export function canonicalReplacementProposal(value: DocumentReplacementProposal & {
    contentId: string;
}): string {
    const keys = ["contentId", "generation", "stepId", "assetId", "replacementAssetId", "baselineDigest", "altText", "decorative", "confirmation"];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length
        || Object.keys(value).some(key => !keys.includes(key)) || value.confirmation !== true
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000
        || typeof value.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(value.baselineDigest))
        return invalidDraft();
    const alt = annotationBaseline({ annotations: [], altText: value.altText, decorative: value.decorative });
    const assetId = draftId(value.assetId), replacementAssetId = draftId(value.replacementAssetId);
    if (assetId === replacementAssetId)
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation, stepId: draftId(value.stepId),
        assetId, replacementAssetId, baselineDigest: value.baselineDigest, altText: alt.altText, decorative: alt.decorative, confirmation: true });
}
/** Actual receipt comparison binds asset identity and all screenshot presentation values. */
export function canonicalReplacementState(value: DocumentAnnotationBaseline & {
    assetId: string;
}): string {
    return canonicalRedactionState(value);
}
