import type { DemoDraft } from './draft-types';
import type { DemoCtaSave } from './demo-cta-save';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoCtaSave } from './demo-cta-save';
export type DemoCtaSaveProposal = {
    generation: number;
    action: 'change' | 'undo' | 'redo';
    ctaId: string;
    before: DemoCtaSave;
    after: DemoCtaSave;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoCtaSaveOperation = {
    operationId: string;
    action: DemoCtaSaveProposal['action'];
    ctaId: string;
    before: DemoCtaSave;
    after: DemoCtaSave;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoCtaSaveStatus = {
    operation: DemoCtaSaveOperation | null;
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
export type DemoCtaSaveOutcome = Omit<DemoCtaSaveStatus, 'operation'> & {
    operation: DemoCtaSaveOperation;
    recovered: boolean;
};
/** Reserve one PostgreSQL integer revision for the confirmed forward Save. */
export const DEMO_CTA_SAVE_MAX_REVIEWED_REVISION = 2147483646;
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
function generation(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 999999999)
        return invalidDraft();
    return value;
}
function revision(value: unknown, max: number): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max)
        return invalidDraft();
    return value;
}
function bundles(before: unknown, after: unknown) {
    const a = validateDemoCtaSave(before), b = validateDemoCtaSave(after);
    if (JSON.stringify(a) === JSON.stringify(b))
        return invalidDraft();
    return { before: a, after: b };
}
export function canonicalDemoCtaSaveProposal(value: DemoCtaSaveProposal & {
    contentId: string;
}): string {
    const p = exact(value, ['contentId', 'generation', 'action', 'ctaId', 'before', 'after', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
    const common = { contentId: draftId(p.contentId), generation: generation(p.generation), action: p.action, ctaId: draftId(p.ctaId), ...bundles(p.before, p.after) };
    if (p.action === 'change' && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, expectedRevision: revision(p.expectedRevision, DEMO_CTA_SAVE_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if ((p.action === 'undo' || p.action === 'redo') && p.expectedRevision === null)
        return JSON.stringify({ ...common, expectedRevision: null, sourceOperationId: uuid(p.sourceOperationId), expectedOperationId: uuid(p.expectedOperationId) });
    return invalidDraft();
}
/** Exact immutable receipt shape, independently useful before any client merge. */
export function validateDemoCtaSaveOperation(value: unknown): DemoCtaSaveOperation {
    const r = exact(value, ['operationId', 'action', 'ctaId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
    if (r.action !== 'change' && r.action !== 'undo' && r.action !== 'redo')
        return invalidDraft();
    const sourceOperationId = r.action === 'change' ? (r.sourceOperationId === null ? null : invalidDraft()) : uuid(r.sourceOperationId);
    return { operationId: uuid(r.operationId), action: r.action, ctaId: draftId(r.ctaId), ...bundles(r.before, r.after), sourceOperationId, generation: generation(r.generation), revision: revision(r.revision, DEMO_CTA_SAVE_MAX_REVIEWED_REVISION + 1) };
}
