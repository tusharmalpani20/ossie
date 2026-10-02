import type { DocumentRemovalSaveHistory } from "./document-removal-history";
import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import type { DocumentAnnotationStep } from "./document-annotations";
import { draftId, draftString, invalidDraft } from "./draft-validation";
export type DocumentRemovalState = {assetId:null;annotations:[];altText:string;decorative:false};
export function removalState(value:unknown):DocumentRemovalState {return JSON.parse(canonicalRemovalState(value as DocumentRemovalState)) as DocumentRemovalState;}
export type DocumentRemovalReview = {
    content: DocumentHistoryContext;
    step: DocumentAnnotationStep;
    baselineDigest: string;
};
export type DocumentRemovalProposal = {
    generation: number;
    stepId: string;
    assetId: string;
    baselineDigest: string;
    confirmation: true;
};
export type DocumentRemovalOperation = {
    operationId: string;
    stepId: string;
    sourceAssetId: string;
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
    history?: DocumentRemovalSaveHistory | null;
};
export type DocumentRemovalStatus = {
    operation: DocumentRemovalOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentRemovalOutcome = Omit<DocumentRemovalStatus, "operation"> & {
    operation: DocumentRemovalOperation;
    recovered: boolean;
};
export function canonicalRemovalProposal(value: DocumentRemovalProposal & {
    contentId: string;
}): string {
    const keys = ["contentId", "generation", "stepId", "assetId", "baselineDigest", "confirmation"];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length
        || Object.keys(value).some(key => !keys.includes(key)) || value.confirmation !== true
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000
        || typeof value.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(value.baselineDigest))
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation,
        stepId: draftId(value.stepId), assetId: draftId(value.assetId), baselineDigest: value.baselineDigest, confirmation: true });
}
/** Bind the actual absent image and retained alt; absence is not Decorative. */
export function canonicalRemovalState(value: DocumentRemovalState): string {
    const keys = ["assetId", "annotations", "altText", "decorative"];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length
        || Object.keys(value).some(key => !keys.includes(key)) || value.assetId !== null || value.decorative !== false
        || !Array.isArray(value.annotations) || value.annotations.length)
        return invalidDraft();
    const altText = draftString(value.altText, 0, 1000);
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(altText))
        return invalidDraft();
    return JSON.stringify({ assetId: null, annotations: [], altText, decorative: false });
}
