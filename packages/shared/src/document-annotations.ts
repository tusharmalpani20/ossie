import type { DocumentAnnotationSaveHistory } from "./document-annotation-history";
import type { DocumentDraft, DocumentHighlight, DocumentAnnotation, DocumentAnnotationAppearance, DocumentCrop } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import { draftId, draftString, draftPosition, invalidDraft, DRAFT_MAX_ACTIONS } from "./draft-validation";
export type DocumentAnnotationBaseline = {
    annotations: DocumentAnnotation[];
    altText: string;
    decorative: boolean;
    crop?: DocumentCrop;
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
export type DocumentAnnotationProposal = Omit<DocumentAnnotationBaseline, "crop"> & {
    crop?: DocumentCrop | null;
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
    history?: DocumentAnnotationSaveHistory | null;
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
function fields(value: unknown, keys: string[], optional: string[] = []): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return invalidDraft();
    const actual = Object.keys(value);
    if (keys.some(key => !actual.includes(key)) || actual.some(key => !keys.includes(key) && !optional.includes(key)))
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
        const type = value && typeof value === "object" ? (value as {
            type?: unknown;
        }).type : undefined;
        const mark = fields(value, type === "arrow"
            ? ["id", "type", "x", "y", "endX", "endY", "label"]
            : ["id", "type", "x", "y", "width", "height", "label"], type === "blur" ? [] : ["color", "placement"]);
        const id = draftId(mark.id);
        if (ids.has(id) || mark.type !== "highlight" && mark.type !== "box" && mark.type !== "arrow" && mark.type !== "blur")
            return invalidDraft();
        ids.add(id);
        const label = unicode(draftString(mark.label, 1, 1000));
        if (!label.trim())
            return invalidDraft();
        const { color, placement } = mark;
        // Omit defaults so legacy annotation digests keep their exact bytes.
        const appearance: DocumentAnnotationAppearance = {};
        if (Object.hasOwn(mark, "color")) {
            if (color !== "primary" && color !== "highlight") return invalidDraft();
            appearance.color = color;
        }
        if (Object.hasOwn(mark, "placement")) {
            if (placement !== "top" && placement !== "right" && placement !== "bottom" && placement !== "left") return invalidDraft();
            appearance.placement = placement;
        }
        const x = draftPosition(mark.x), y = draftPosition(mark.y);
        if (mark.type === "arrow") {
            const endX = draftPosition(mark.endX), endY = draftPosition(mark.endY);
            if (x === endX && y === endY)
                return invalidDraft();
            return { id, type: "arrow", x, y, endX, endY, label, ...appearance };
        }
        const { width, height } = mark;
        if ([width, height].some(n => typeof n !== "number" || !Number.isFinite(n)) || (width as number) <= 0 || (height as number) <= 0 || x + (width as number) > 1 || y + (height as number) > 1)
            return invalidDraft();
        // Keep the original rectangle key order and exact valid values: existing
        // baseline/proposal digests remain valid after adding the new mark kind.
        return { id, type: mark.type, x, y, width: width as number, height: height as number, label, ...appearance };
    });
}
/** Compatibility validator for consumers explicitly requiring Highlight-only marks. */
export function validateDocumentHighlights(value: unknown): DocumentHighlight[] {
    const annotations = validateDocumentAnnotations(value);
    if (annotations.some(mark => mark.type !== "highlight"))
        return invalidDraft();
    return annotations as DocumentHighlight[];
}
function hasCrop(value: unknown): boolean {
    return value !== null && typeof value === "object" && Object.hasOwn(value, "crop");
}
export function validateDocumentCrop(value: unknown): DocumentCrop {
    const crop = fields(value, ["x", "y", "width", "height"]);
    const x = draftPosition(crop.x), y = draftPosition(crop.y), width = crop.width, height = crop.height;
    // Positive sizes cannot start at the far edge, even when float addition
    // would round a tiny out-of-bounds extent back to exactly one.
    if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height)
        || width <= 0 || height <= 0 || x >= 1 || y >= 1 || x + width > 1 || y + height > 1)
        return invalidDraft();
    return { x, y, width, height };
}
export function annotationBaseline(value: unknown): DocumentAnnotationBaseline {
    const baseline = fields(value, ["annotations", "altText", "decorative", ...(hasCrop(value) ? ["crop"] : [])]);
    if (typeof baseline.decorative !== "boolean")
        return invalidDraft();
    const altText = unicode(draftString(baseline.altText, baseline.decorative ? 0 : 1, 1000));
    if (!baseline.decorative && !altText.trim())
        return invalidDraft();
    return { annotations: validateDocumentAnnotations(baseline.annotations), altText, decorative: baseline.decorative,
        ...(hasCrop(baseline) ? { crop: validateDocumentCrop(baseline.crop) } : {}) };
}
export function canonicalAnnotationBaseline(value: DocumentAnnotationBaseline): string { return JSON.stringify(annotationBaseline(value)); }
export function canonicalAnnotationProposal(value: DocumentAnnotationProposal & {
    contentId: string;
}): string {
    const input = fields(value, ["contentId", "generation", "stepId", "assetId", "baselineDigest", "annotations", "altText", "decorative", ...(hasCrop(value) ? ["crop"] : [])]);
    if (!Number.isSafeInteger(input.generation) || Number(input.generation) < 1 || Number(input.generation) > 1000000000 || typeof input.baselineDigest !== "string" || !/^[0-9a-f]{64}$/.test(input.baselineDigest))
        return invalidDraft();
    return JSON.stringify({ contentId: draftId(input.contentId), generation: input.generation, stepId: draftId(input.stepId), assetId: draftId(input.assetId), baselineDigest: input.baselineDigest, ...annotationBaseline({ annotations: input.annotations, altText: input.altText, decorative: input.decorative }),
        ...(hasCrop(input) ? { crop: input.crop === null ? null : validateDocumentCrop(input.crop) } : {}) });
}
