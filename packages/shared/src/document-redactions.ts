import type { DocumentRedactionSaveHistory } from "./document-redaction-history";
import type { DocumentCrop, DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { annotationBaseline, validateDocumentCrop, type DocumentAnnotationReview, type DocumentAnnotationBaseline } from "./document-annotations";
import { draftId, invalidDraft } from "./draft-validation";
export type DocumentRedactionReview = Omit<DocumentAnnotationReview, "source"> & {
    source: {
        width: number;
        height: number;
        pages: number;
    };
};
export type DocumentRedactionProposal = {
    generation: number;
    stepId: string;
    assetId: string;
    baselineDigest: string;
    region: DocumentCrop;
    altText: string;
    decorative: boolean;
    confirmation: true;
};
export type DocumentRedactionOperation = {
    history?: DocumentRedactionSaveHistory | null;
    operationId: string;
    stepId: string;
    sourceAssetId: string;
    assetId: string;
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
};
export type DocumentRedactionStatus = {
    operation: DocumentRedactionOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentRedactionOutcome = Omit<DocumentRedactionStatus, "operation"> & {
    operation: DocumentRedactionOperation;
    recovered: boolean;
};
/** Outward rounding covers every source pixel touched by the reviewed region. */
export function redactionPixelBounds(region: DocumentCrop, source: { width: number; height: number }) {
    const left = Math.floor(region.x * source.width);
    const top = Math.floor(region.y * source.height);
    const right = Math.min(source.width, Math.max(left + 1, Math.ceil((region.x + region.width) * source.width)));
    const bottom = Math.min(source.height, Math.max(top + 1, Math.ceil((region.y + region.height) * source.height)));
    return { left, top, right, bottom };
}
/** Exact fixed-key JSON binds one reviewed region without accepting replacement bytes. */
export function canonicalRedactionProposal(value: DocumentRedactionProposal & {
    contentId: string;
}): string {
    const keys = ["contentId", "generation", "stepId", "assetId", "baselineDigest", "region", "altText", "decorative", "confirmation"];
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length
        || Object.keys(value).some(key => !keys.includes(key)) || value.confirmation !== true
        || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1000000000
        || typeof value.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(value.baselineDigest))
        return invalidDraft();
    const alt = annotationBaseline({ annotations: [], altText: value.altText, decorative: value.decorative });
    return JSON.stringify({ contentId: draftId(value.contentId), generation: value.generation,
        stepId: draftId(value.stepId), assetId: draftId(value.assetId), baselineDigest: value.baselineDigest,
        region: validateDocumentCrop(value.region), altText: alt.altText, decorative: alt.decorative, confirmation: true });
}
/** Receipt comparison includes the actual resulting asset, alt/role, marks and retained Crop. */
export function canonicalRedactionState(value: DocumentAnnotationBaseline & {
    assetId: string;
}): string {
    const { assetId, ...baseline } = value;
    return JSON.stringify({ assetId: draftId(assetId), ...annotationBaseline(baseline) });
}
