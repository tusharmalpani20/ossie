import type { DemoDraft } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoTextNoteSave, canonicalDemoTextNoteSave, type DemoTextNoteSave } from './demo-text-note-save';
export type DemoTextNoteSaveProposal = {
    generation: number;
    action: 'change' | 'undo' | 'redo';
    noteId: string;
    before: DemoTextNoteSave;
    after: DemoTextNoteSave;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoTextNoteSaveOperation = {
    operationId: string;
    action: DemoTextNoteSaveProposal['action'];
    noteId: string;
    before: DemoTextNoteSave;
    after: DemoTextNoteSave;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoTextNoteSaveStatus = {
    operation: DemoTextNoteSaveOperation | null;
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
export type DemoTextNoteSaveOutcome = Omit<DemoTextNoteSaveStatus, 'operation'> & {
    operation: DemoTextNoteSaveOperation;
    recovered: boolean;
};
/** Reserve one PostgreSQL integer revision for the confirmed forward Save. */
export const DEMO_TEXT_NOTE_SAVE_MAX_REVIEWED_REVISION = 2147483646;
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
    const a = validateDemoTextNoteSave(before), b = validateDemoTextNoteSave(after);
    if (canonicalDemoTextNoteSave(a) === canonicalDemoTextNoteSave(b))
        return invalidDraft();
    return { before: a, after: b };
}
export function canonicalDemoTextNoteSaveProposal(value: DemoTextNoteSaveProposal & {
    contentId: string;
}) {
    const p = exact(value, ['contentId', 'generation', 'action', 'noteId', 'before', 'after', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
    const common = { contentId: draftId(p.contentId), generation: generation(p.generation), action: p.action, noteId: draftId(p.noteId), ...bundles(p.before, p.after) };
    if (p.action === 'change' && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, expectedRevision: revision(p.expectedRevision, DEMO_TEXT_NOTE_SAVE_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if ((p.action === 'undo' || p.action === 'redo') && p.expectedRevision === null)
        return JSON.stringify({ ...common, expectedRevision: null, sourceOperationId: uuid(p.sourceOperationId), expectedOperationId: uuid(p.expectedOperationId) });
    return invalidDraft();
}
/** Exact immutable before/after rectangles are copied independently of later current state. */
export function validateDemoTextNoteSaveOperation(value: unknown): DemoTextNoteSaveOperation {
    const r = exact(value, ['operationId', 'action', 'noteId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
    if (r.action !== 'change' && r.action !== 'undo' && r.action !== 'redo')
        return invalidDraft();
    const sourceOperationId = r.action === 'change' ? (r.sourceOperationId === null ? null : invalidDraft()) : uuid(r.sourceOperationId);
    return { operationId: uuid(r.operationId), action: r.action, noteId: draftId(r.noteId), ...bundles(r.before, r.after), sourceOperationId, generation: generation(r.generation), revision: revision(r.revision, DEMO_TEXT_NOTE_SAVE_MAX_REVIEWED_REVISION + 1) };
}
