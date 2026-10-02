import type { DocumentDraft, DocumentHighlight, DocumentAnnotation } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { draftId, draftString, invalidDraft, DRAFT_MAX_ACTIONS } from "./draft-validation";
export type DocumentAnnotationBaseline = {
    annotations: DocumentAnnotation[];
    altText: string;
    decorative: boolean;
};
export type DocumentAnnotationStep = DocumentAnnotationBaseline & {
    id: string;
    title: string;
    assetId: string;
};
export type DocumentAnnotationReview = {
    content: DocumentHistoryContext;
    step: DocumentAnnotationStep;
    source: {
        width: number;
        height: number;
    };
    baselineDigest: string;
};
export type DocumentAnnotationProposal = DocumentAnnotationBaseline & {
    generation: number;
    stepId: string;
    assetId: string;
    baselineDigest: string;
};
export type DocumentAnnotationOperation = {
    operationId: string;
    stepId: string;
    assetId: string;
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
    changed: boolean;
};
export type DocumentAnnotationStatus = {
    operation: DocumentAnnotationOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentAnnotationOutcome = Omit<DocumentAnnotationStatus, "operation"> & {
    operation: DocumentAnnotationOperation;
    recovered: boolean;
};
function fields(value: unknown, keys: string[]): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
function unicode(value: string): string {
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value))
        return invalidDraft();
    return value;
}
export function validateDocumentAnnotations(value: unknown): DocumentAnnotation[] {
    if (!Array.isArray(value) || value.length > DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const ids = new Set<string>();
    return value.map<DocumentAnnotation>(value => {
        const mark = fields(value, ["id", "type", "x", "y", "width", "height", "label"]);
        const id = draftId(mark.id);
        if (ids.has(id) || mark.type !== "highlight" && mark.type !== "box")
            return invalidDraft();
        ids.add(id);
        const { x, y, width, height } = mark;
        if ([x, y, width, height].some(n => typeof n !== "number" || !Number.isFinite(n)) || (x as number) < 0 || (y as number) < 0 || (width as number) <= 0 || (height as number) <= 0 || (x as number) + (width as number) > 1 || (y as number) + (height as number) > 1)
            return invalidDraft();
        const label = unicode(draftString(mark.label, 1, 1000));
        if (!label.trim())
            return invalidDraft();
        return { id, type: mark.type, x: x as number, y: y as number, width: width as number, height: height as number, label };
    });
}
/** Compatibility validator for consumers explicitly requiring Highlight-only marks. */
export function validateDocumentHighlights(value: unknown): DocumentHighlight[] {
    const annotations = validateDocumentAnnotations(value);
    if (annotations.some(mark => mark.type !== "highlight")) return invalidDraft();
    return annotations as DocumentHighlight[];
}
export function annotationBaseline(value: unknown): DocumentAnnotationBaseline {
    const baseline = fields(value, ["annotations", "altText", "decorative"]);
    if (typeof baseline.decorative !== "boolean")
        return invalidDraft();
    const altText = unicode(draftString(baseline.altText, baseline.decorative ? 0 : 1, 1000));
    if (!baseline.decorative && !altText.trim())
        return invalidDraft();
    return { annotations: validateDocumentAnnotations(baseline.annotations), altText, decorative: baseline.decorative };
}
export function canonicalAnnotationBaseline(value: DocumentAnnotationBaseline): string { return JSON.stringify(annotationBaseline(value)); }
export function canonicalAnnotationProposal(value: DocumentAnnotationProposal & {
    contentId: string;
}): string {
    const input = fields(value, ["contentId", "generation", "stepId", "assetId", "baselineDigest", "annotations", "altText", "decorative"]);
    if (!Number.isSafeInteger(input.generation) || Number(input.generation) < 1 || Number(input.generation) > 1000000000 || typeof input.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(input.baselineDigest))
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(input.contentId), generation: input.generation, stepId: draftId(input.stepId), assetId: draftId(input.assetId), baselineDigest: input.baselineDigest, ...annotationBaseline({ annotations: input.annotations, altText: input.altText, decorative: input.decorative }) });
}
