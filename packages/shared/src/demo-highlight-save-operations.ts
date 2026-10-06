import type { DemoDraft } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoHighlightSave, canonicalDemoHighlightSave, type DemoHighlightSave } from './demo-highlight-save';
export type DemoHighlightSaveProposal = {
    generation: number;
    action: 'change' | 'undo' | 'redo';
    highlightId: string;
    before: DemoHighlightSave;
    after: DemoHighlightSave;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoHighlightSaveOperation = {
    operationId: string;
    action: DemoHighlightSaveProposal['action'];
    highlightId: string;
    before: DemoHighlightSave;
    after: DemoHighlightSave;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoHighlightSaveStatus = {
    operation: DemoHighlightSaveOperation | null;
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
export type DemoHighlightSaveOutcome = Omit<DemoHighlightSaveStatus, 'operation'> & {
    operation: DemoHighlightSaveOperation;
    recovered: boolean;
};
/** Reserve one PostgreSQL integer revision for the confirmed forward Save. */
export const DEMO_HIGHLIGHT_SAVE_MAX_REVIEWED_REVISION = 2147483646;
function exact(value: unknown, keys: string[]) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
function uuid(value: unknown) { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    return invalidDraft(); return value.toLowerCase(); }
function generation(value: unknown) { if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 999999999)
    return invalidDraft(); return value; }
function revision(value: unknown, max: number) { if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max)
    return invalidDraft(); return value; }
function bundles(before: unknown, after: unknown) {
    const a = validateDemoHighlightSave(before), b = validateDemoHighlightSave(after);
    if (canonicalDemoHighlightSave(a) === canonicalDemoHighlightSave(b))
        return invalidDraft();
    return { before: a, after: b };
}
export function canonicalDemoHighlightSaveProposal(value: DemoHighlightSaveProposal & {
    contentId: string;
}) {
    const p = exact(value, ['contentId', 'generation', 'action', 'highlightId', 'before', 'after', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
    const common = { contentId: draftId(p.contentId), generation: generation(p.generation), action: p.action, highlightId: draftId(p.highlightId), ...bundles(p.before, p.after) };
    if (p.action === 'change' && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, expectedRevision: revision(p.expectedRevision, DEMO_HIGHLIGHT_SAVE_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if ((p.action === 'undo' || p.action === 'redo') && p.expectedRevision === null)
        return JSON.stringify({ ...common, expectedRevision: null, sourceOperationId: uuid(p.sourceOperationId), expectedOperationId: uuid(p.expectedOperationId) });
    return invalidDraft();
}
/** Exact immutable before/after settings are copied independently of later current state. */
export function validateDemoHighlightSaveOperation(value: unknown): DemoHighlightSaveOperation {
    const r = exact(value, ['operationId', 'action', 'highlightId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
    if (r.action !== 'change' && r.action !== 'undo' && r.action !== 'redo')
        return invalidDraft();
    const sourceOperationId = r.action === 'change' ? (r.sourceOperationId === null ? null : invalidDraft()) : uuid(r.sourceOperationId);
    return { operationId: uuid(r.operationId), action: r.action, highlightId: draftId(r.highlightId), ...bundles(r.before, r.after), sourceOperationId, generation: generation(r.generation), revision: revision(r.revision, DEMO_HIGHLIGHT_SAVE_MAX_REVIEWED_REVISION + 1) };
}
