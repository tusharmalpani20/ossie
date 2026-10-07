import type { DemoScreenshotScreen } from './draft-types';
import type { DemoScreenStatus } from './demo-screen-operations';
import { draftId, draftString, invalidDraft } from './draft-validation';

export type DemoScreenReplacementProposal = {
    generation: number;
    action: 'replace' | 'undo' | 'redo';
    screenId: string;
    expectedScreenDigest: string;
    replacement: { assetId: string; altText: string; keepGuides: boolean } | null;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoScreenReplacementOperation = {
    operationId: string;
    action: DemoScreenReplacementProposal['action'];
    screenId: string;
    beforeDigest: string;
    afterDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
    history: { before: DemoScreenshotScreen; after: DemoScreenshotScreen } | null;
};
export type DemoScreenReplacementStatus = Omit<DemoScreenStatus, 'operation'> & {
    operation: DemoScreenReplacementOperation | null;
};
export type DemoScreenReplacementOutcome = Omit<DemoScreenReplacementStatus, 'operation'> & {
    operation: DemoScreenReplacementOperation;
    recovered: boolean;
};
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return invalidDraft();
    return value.toLowerCase();
}
function replacement(value: unknown): NonNullable<DemoScreenReplacementProposal['replacement']> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
    const p = value as Record<string, unknown>;
    if (Object.keys(p).length !== 3 || Object.keys(p).some(key => !['assetId', 'altText', 'keepGuides'].includes(key)) || typeof p.keepGuides !== 'boolean') return invalidDraft();
    const altText = draftString(p.altText, 1, 1000);
    if (!altText.trim() || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(altText)) return invalidDraft();
    return { assetId: draftId(p.assetId), altText, keepGuides: p.keepGuides };
}
/** Dimensions are deliberately absent: the server verifies authoritative destination metadata. */
export function canonicalDemoScreenReplacementProposal(value: DemoScreenReplacementProposal & { contentId: string }): string {
    const keys = ['contentId', 'generation', 'action', 'screenId', 'expectedScreenDigest', 'replacement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 9 || Object.keys(value).some(key => !keys.includes(key)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9 || typeof value.expectedScreenDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.expectedScreenDigest)) return invalidDraft();
    const contentId = draftId(value.contentId), screenId = draftId(value.screenId);
    if (value.action === 'replace' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null) {
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
            replacement: replacement(value.replacement), expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    }
    if ((value.action === 'undo' || value.action === 'redo') && value.replacement === null && value.expectedRevision === null) {
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId, expectedScreenDigest: value.expectedScreenDigest,
            replacement: null, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    }
    return invalidDraft();
}
