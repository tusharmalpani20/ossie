import type { DocumentAttachmentSaveHistory } from "./document-attachment-history";
import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { canonicalRemovalState } from "./document-removals";
import { canonicalReplacementState } from "./document-replacements";
import { annotationBaseline, type DocumentAnnotationBaseline } from "./document-annotations";
import { draftId, invalidDraft } from "./draft-validation";
export type DocumentAttachmentStep = {
    id: string;
    title: string;
    assetId: null;
    annotations: [
    ];
    altText: string;
    decorative: false;
};
export type DocumentAttachmentReview = {
    captureOperationId?: string;
    content: DocumentHistoryContext;
    step: DocumentAttachmentStep;
    baselineDigest: string;
    attachment: {
        id: string;
        title: string;
        width: number;
        height: number;
        mimeType: string;
        altText: string;
    };
};
export type DocumentAttachmentProposal = {
    captureOperationId?: string;
    generation: number;
    stepId: string;
    assetId: null;
    attachmentAssetId: string;
    baselineDigest: string;
    altText: string;
    decorative: boolean;
    confirmation: true;
};
export type DocumentAttachmentOperation = {
    history?: DocumentAttachmentSaveHistory | null;
    operationId: string;
    stepId: string;
    assetId: string;
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
};
export type DocumentAttachmentStatus = {
    operation: DocumentAttachmentOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentAttachmentOutcome = Omit<DocumentAttachmentStatus, "operation"> & {
    operation: DocumentAttachmentOperation;
    recovered: boolean;
};
export function canonicalAttachmentProposal(value: DocumentAttachmentProposal & {
    contentId: string;
}): string {
    const keys = ["contentId", "generation", "stepId", "assetId", "attachmentAssetId", "baselineDigest", "altText", "decorative", "confirmation"];
    const hasCapture = value != null && Object.hasOwn(value, "captureOperationId");
    const captureDescriptor = hasCapture ? Object.getOwnPropertyDescriptor(value, "captureOperationId") : null;
    if (hasCapture) keys.push("captureOperationId");
    if (!value || typeof value !== "object" || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length
        || Reflect.ownKeys(value).some(key => typeof key !== "string" || !keys.includes(key))
        || (!hasCapture && "captureOperationId" in value)
        || (hasCapture && (captureDescriptor?.enumerable !== true || !Object.hasOwn(captureDescriptor, "value")))
        || value.confirmation !== true || value.assetId !== null
        || (hasCapture && (typeof value.captureOperationId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.captureOperationId)))
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000
        || typeof value.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(value.baselineDigest))
        return invalidDraft();
    const reviewed = annotationBaseline({ annotations: [], altText: value.altText, decorative: value.decorative });
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation, stepId: draftId(value.stepId), assetId: null,
        attachmentAssetId: draftId(value.attachmentAssetId), baselineDigest: value.baselineDigest, altText: reviewed.altText, decorative: reviewed.decorative, confirmation: true,
        // Omission preserves existing receipt digests; present UUID spelling is part of the proposal identity.
        ...(hasCapture ? { captureOperationId: value.captureOperationId } : {}) });
}
export const canonicalAttachmentBaseline = canonicalRemovalState;
export function canonicalAttachmentState(value: DocumentAnnotationBaseline & {
    assetId: string;
}): string { return canonicalReplacementState(value); }
