import type { DemoDraft, DemoHighlightInput } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoHighlightInput, validateDemoHighlightPlacement, type DemoHighlightPlacement } from './demo-highlight-model';
export type DemoHighlightProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    highlightId: string | null;
    highlight: DemoHighlightInput | null;
    placement: DemoHighlightPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoHighlightOperation = {
    operationId: string;
    action: DemoHighlightProposal['action'];
    highlightId: string;
    placement: DemoHighlightPlacement;
    highlightDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoHighlightStatus = {
    operation: DemoHighlightOperation | null;
    content: {
        id: string;
        projectId: string;
        kind: 'demo';
        title: string;
        revision: number;
        generation: number;
    };
    draft: DemoDraft;
    stateBase64: string;
};
export type DemoHighlightOutcome = Omit<DemoHighlightStatus, 'operation'> & {
    operation: DemoHighlightOperation;
    recovered: boolean;
};
/** Leave one PostgreSQL integer revision for the forward Create or Delete. */
export const DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION = 2147483646;
function exact(value: unknown, keys: string[]) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
function generation(value: unknown) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 999999999)
        return invalidDraft();
    return value;
}
function revision(value: unknown, max: number) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max)
        return invalidDraft();
    return value;
}
export function canonicalDemoHighlightProposal(value: DemoHighlightProposal & {
    contentId: string;
}) {
    const p = exact(value, ['contentId', 'generation', 'action', 'highlightId', 'highlight', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
    const common = { contentId: draftId(p.contentId), generation: generation(p.generation), action: p.action };
    const placement = validateDemoHighlightPlacement(p.placement);
    if (p.action === 'create' && p.highlightId === null && p.highlight !== null && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, highlightId: null, highlight: validateDemoHighlightInput(p.highlight), placement, expectedRevision: revision(p.expectedRevision, DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if (p.action === 'delete' && p.highlight === null && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, highlightId: draftId(p.highlightId), highlight: null, placement, expectedRevision: revision(p.expectedRevision, DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if ((p.action === 'remove' || p.action === 'restore') && p.highlight === null && p.expectedRevision === null)
        return JSON.stringify({ ...common, highlightId: draftId(p.highlightId), highlight: null, placement, expectedRevision: null, sourceOperationId: uuid(p.sourceOperationId), expectedOperationId: uuid(p.expectedOperationId) });
    return invalidDraft();
}
/** Copies an exact immutable receipt before callers bind it to their prepared attempt. */
export function validateDemoHighlightOperation(value: unknown): DemoHighlightOperation {
    const r = exact(value, ['operationId', 'action', 'highlightId', 'placement', 'highlightDigest', 'sourceOperationId', 'generation', 'revision']);
    if (r.action !== 'create' && r.action !== 'delete' && r.action !== 'remove' && r.action !== 'restore')
        return invalidDraft();
    if (typeof r.highlightDigest !== 'string' || !/^[a-f0-9]{64}$/.test(r.highlightDigest))
        return invalidDraft();
    const sourceOperationId = r.action === 'create' || r.action === 'delete' ? (r.sourceOperationId === null ? null : invalidDraft()) : uuid(r.sourceOperationId);
    return { operationId: uuid(r.operationId), action: r.action, highlightId: draftId(r.highlightId), placement: validateDemoHighlightPlacement(r.placement), highlightDigest: r.highlightDigest, sourceOperationId, generation: generation(r.generation), revision: revision(r.revision, DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION + 1) };
}
