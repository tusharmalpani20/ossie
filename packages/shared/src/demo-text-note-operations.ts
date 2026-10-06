import type { DemoDraft, DemoTextNoteInput } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoTextNoteInput, validateDemoTextNotePlacement, type DemoTextNotePlacement } from './demo-text-note-model';
export type DemoTextNoteProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    noteId: string | null;
    note: DemoTextNoteInput | null;
    placement: DemoTextNotePlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoTextNoteOperation = {
    operationId: string;
    action: DemoTextNoteProposal['action'];
    noteId: string;
    placement: DemoTextNotePlacement;
    noteDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoTextNoteStatus = {
    operation: DemoTextNoteOperation | null;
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
export type DemoTextNoteOutcome = Omit<DemoTextNoteStatus, 'operation'> & {
    operation: DemoTextNoteOperation;
    recovered: boolean;
};
/** Leave one PostgreSQL integer revision for the forward Create or Delete. */
export const DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION = 2147483646;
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
export function canonicalDemoTextNoteProposal(value: DemoTextNoteProposal & {
    contentId: string;
}) {
    const p = exact(value, ['contentId', 'generation', 'action', 'noteId', 'note', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
    const common = { contentId: draftId(p.contentId), generation: generation(p.generation), action: p.action };
    const placement = validateDemoTextNotePlacement(p.placement);
    if (p.action === 'create' && p.noteId === null && p.note !== null && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, noteId: null, note: validateDemoTextNoteInput(p.note), placement, expectedRevision: revision(p.expectedRevision, DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if (p.action === 'delete' && p.note === null && p.sourceOperationId === null && p.expectedOperationId === null)
        return JSON.stringify({ ...common, noteId: draftId(p.noteId), note: null, placement, expectedRevision: revision(p.expectedRevision, DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION), sourceOperationId: null, expectedOperationId: null });
    if ((p.action === 'remove' || p.action === 'restore') && p.note === null && p.expectedRevision === null)
        return JSON.stringify({ ...common, noteId: draftId(p.noteId), note: null, placement, expectedRevision: null, sourceOperationId: uuid(p.sourceOperationId), expectedOperationId: uuid(p.expectedOperationId) });
    return invalidDraft();
}
/** Copies an exact immutable receipt before callers bind it to their prepared attempt. */
export function validateDemoTextNoteOperation(value: unknown): DemoTextNoteOperation {
    const r = exact(value, ['operationId', 'action', 'noteId', 'placement', 'noteDigest', 'sourceOperationId', 'generation', 'revision']);
    if (r.action !== 'create' && r.action !== 'delete' && r.action !== 'remove' && r.action !== 'restore')
        return invalidDraft();
    if (typeof r.noteDigest !== 'string' || !/^[a-f0-9]{64}$/.test(r.noteDigest))
        return invalidDraft();
    const sourceOperationId = r.action === 'create' || r.action === 'delete' ? (r.sourceOperationId === null ? null : invalidDraft()) : uuid(r.sourceOperationId);
    return { operationId: uuid(r.operationId), action: r.action, noteId: draftId(r.noteId), placement: validateDemoTextNotePlacement(r.placement), noteDigest: r.noteDigest, sourceOperationId, generation: generation(r.generation), revision: revision(r.revision, DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION + 1) };
}
