import * as Y from 'yjs';
import { validateDemoTextNoteState } from './draft-demo-text-note-result';
import { demoTextNoteRecords, getDraftTextNoteSave, validateDemoTextNoteSave, validateDemoTextNoteSaveOperation, type DemoTextNoteSave, type DemoTextNoteSaveProposal, type DemoTextNoteSaveStatus } from '@ossie/shared';
const ulid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export function validateTextNoteSaveContent(value: unknown, id: string, projectId?: string) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('The Text note position Save content is unavailable.');
    const c = value as Record<string, unknown>;
    if (
        c.id !== id || typeof c.projectId !== 'string' || !ulid.test(c.projectId) ||
        (projectId !== undefined && c.projectId !== projectId) || c.kind !== 'demo' ||
        typeof c.title !== 'string' || !c.title.length || c.title.length > 255 ||
        !Number.isSafeInteger(c.revision) || Number(c.revision) < 1 || Number(c.revision) > 2147483647 ||
        !Number.isSafeInteger(c.generation) || Number(c.generation) < 1 || Number(c.generation) > 999999999
    )
        throw Error('The Text note position Save content is unavailable.');
}
const same = (a: DemoTextNoteSave, b: DemoTextNoteSave) => JSON.stringify(validateDemoTextNoteSave(a)) === JSON.stringify(validateDemoTextNoteSave(b));
/** Decode bounded native state and compare its entire claimed canonical projection. */
export function validateTextNoteSaveResult(value: DemoTextNoteSaveStatus, attempt: {
    id: string;
    screenId: string;
    proposal: DemoTextNoteSaveProposal;
}, generation: number) {
    value = structuredClone(value);
    const operation = validateDemoTextNoteSaveOperation(value.operation), p = structuredClone(attempt.proposal);
    if (
        operation.operationId !== attempt.id || operation.action !== p.action || operation.noteId !== p.noteId ||
        operation.sourceOperationId !== p.sourceOperationId || operation.generation !== generation ||
        !same(operation.before, p.before) || !same(operation.after, p.after) ||
        (p.expectedRevision !== null && operation.revision !== p.expectedRevision + 1) ||
        (value.content.generation === generation && value.content.revision < operation.revision)
    )
        throw Error('The Text note position Save receipt could not be confirmed.');
    const {bytes} = validateDemoTextNoteState(value);
    if (value.content.generation === generation) {
        const scratch = new Y.Doc();
        try {
            Y.applyUpdate(scratch, bytes);
            // Later revisions can contain peer edits or a hidden Text note, but cannot remove
            // its retained native record or move it to a different source Screen.
            const record = demoTextNoteRecords(scratch).find(record => record.id === p.noteId);
            if (!record || record.screenId !== attempt.screenId)
                throw Error('The retained Text note owner could not be confirmed.');
            if (value.content.revision === operation.revision && !same(getDraftTextNoteSave(scratch, p.noteId), p.after))
                throw Error('The saved Text note position could not be confirmed.');
        }
        finally {
            scratch.destroy();
        }
    }
    return { operation, bytes };
}
