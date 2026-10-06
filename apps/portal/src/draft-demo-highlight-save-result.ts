import * as Y from 'yjs';
import { validateDemoHighlightState } from './draft-demo-highlight-result';
import { demoHighlightRecords, getDraftHighlightSave, validateDemoHighlightSave, validateDemoHighlightSaveOperation, type DemoHighlightSave, type DemoHighlightSaveProposal, type DemoHighlightSaveStatus } from '@ossie/shared';
const ulid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export function validateHighlightSaveContent(value: unknown, id: string, projectId?: string) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('The Highlight Save content is unavailable.');
    const c = value as Record<string, unknown>;
    if (
        c.id !== id || typeof c.projectId !== 'string' || !ulid.test(c.projectId) ||
        (projectId !== undefined && c.projectId !== projectId) || c.kind !== 'demo' ||
        typeof c.title !== 'string' || !c.title.length || c.title.length > 255 ||
        !Number.isSafeInteger(c.revision) || Number(c.revision) < 1 || Number(c.revision) > 2147483647 ||
        !Number.isSafeInteger(c.generation) || Number(c.generation) < 1 || Number(c.generation) > 999999999
    )
        throw Error('The Highlight Save content is unavailable.');
}
const same = (a: DemoHighlightSave, b: DemoHighlightSave) => JSON.stringify(validateDemoHighlightSave(a)) === JSON.stringify(validateDemoHighlightSave(b));
/** Decode bounded native state and compare its entire claimed canonical projection. */
export function validateHighlightSaveResult(value: DemoHighlightSaveStatus, attempt: {
    id: string;
    screenId: string;
    proposal: DemoHighlightSaveProposal;
}, generation: number) {
    value = structuredClone(value);
    const operation = validateDemoHighlightSaveOperation(value.operation), p = structuredClone(attempt.proposal);
    if (
        operation.operationId !== attempt.id || operation.action !== p.action || operation.highlightId !== p.highlightId ||
        operation.sourceOperationId !== p.sourceOperationId || operation.generation !== generation ||
        !same(operation.before, p.before) || !same(operation.after, p.after) ||
        (p.expectedRevision !== null && operation.revision !== p.expectedRevision + 1) ||
        (value.content.generation === generation && value.content.revision < operation.revision)
    )
        throw Error('The Highlight Save receipt could not be confirmed.');
    const {bytes} = validateDemoHighlightState(value);
    if (value.content.generation === generation) {
        const scratch = new Y.Doc();
        try {
            Y.applyUpdate(scratch, bytes);
            // Later revisions can contain peer edits or a hidden Highlight, but cannot remove
            // its retained native record or move it to a different source Screen.
            const record = demoHighlightRecords(scratch).find(record => record.id === p.highlightId);
            if (!record || record.screenId !== attempt.screenId)
                throw Error('The retained Highlight owner could not be confirmed.');
            if (value.content.revision === operation.revision && !same(getDraftHighlightSave(scratch, p.highlightId), p.after))
                throw Error('The saved Highlight settings could not be confirmed.');
        }
        finally {
            scratch.destroy();
        }
    }
    return { operation, bytes };
}
