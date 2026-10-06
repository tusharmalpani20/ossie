import * as Y from 'yjs';
import { decodeDraft, demoCtaRecords, getDraftCtaSave, validateDemoCtaSave, validateDemoCtaSaveOperation, DRAFT_MAX_STATE_BYTES, type DemoCtaSave, type DemoCtaSaveProposal, type DemoCtaSaveStatus } from '@ossie/shared';
const ulid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export function validateCtaSaveContent(value: unknown, id: string, projectId?: string) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('The CTA Save content is unavailable.');
    const c = value as Record<string, unknown>;
    if (
        c.id !== id || typeof c.projectId !== 'string' || !ulid.test(c.projectId) ||
        (projectId !== undefined && c.projectId !== projectId) || c.kind !== 'demo' ||
        typeof c.title !== 'string' || !c.title.length || c.title.length > 255 ||
        !Number.isSafeInteger(c.revision) || Number(c.revision) < 1 || Number(c.revision) > 2147483647 ||
        !Number.isSafeInteger(c.generation) || Number(c.generation) < 1 || Number(c.generation) > 999999999
    )
        throw Error('The CTA Save content is unavailable.');
}
function stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
        const object = value as Record<string, unknown>;
        return Object.fromEntries(Object.keys(object).sort().map(key => [key, stable(object[key])]));
    }
    return value;
}
const same = (a: DemoCtaSave, b: DemoCtaSave) => JSON.stringify(validateDemoCtaSave(a)) === JSON.stringify(validateDemoCtaSave(b));
/** Decode bounded native state and compare its entire claimed canonical projection. */
export function validateCtaSaveResult(value: DemoCtaSaveStatus, attempt: {
    id: string;
    screenId: string;
    proposal: DemoCtaSaveProposal;
}, generation: number) {
    const operation = validateDemoCtaSaveOperation(value.operation), p = attempt.proposal;
    if (
        operation.operationId !== attempt.id || operation.action !== p.action || operation.ctaId !== p.ctaId ||
        operation.sourceOperationId !== p.sourceOperationId || operation.generation !== generation ||
        !same(operation.before, p.before) || !same(operation.after, p.after) ||
        (p.expectedRevision !== null && operation.revision !== p.expectedRevision + 1) ||
        (value.content.generation === generation && value.content.revision < operation.revision)
    )
        throw Error('The CTA Save receipt could not be confirmed.');
    const raw = value.stateBase64;
    if (
        typeof raw !== 'string' || !raw.length || raw.length > 4 * Math.ceil(DRAFT_MAX_STATE_BYTES / 3) ||
        raw.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)
    )
        throw Error('The saved CTA state is unavailable.');
    const decoded = atob(raw);
    if (!decoded.length || decoded.length > DRAFT_MAX_STATE_BYTES || btoa(decoded) !== raw)
        throw Error('The saved CTA state is unavailable.');
    const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0)), draft = decodeDraft(bytes);
    if (draft.kind !== 'demo' || draft.title !== value.content.title ||
        JSON.stringify(stable(draft)) !== JSON.stringify(stable(value.draft)))
        throw Error('The saved CTA projection could not be confirmed.');
    if (value.content.generation === generation) {
        const scratch = new Y.Doc();
        try {
            Y.applyUpdate(scratch, bytes);
            // Later revisions can contain peer edits or a hidden CTA, but cannot remove
            // its retained native record or move it to a different source Screen.
            const record = demoCtaRecords(scratch).find(record => record.id === p.ctaId);
            if (!record || record.screenId !== attempt.screenId)
                throw Error('The retained CTA owner could not be confirmed.');
            if (value.content.revision === operation.revision && !same(getDraftCtaSave(scratch, p.ctaId), p.after))
                throw Error('The saved CTA settings could not be confirmed.');
        }
        finally {
            scratch.destroy();
        }
    }
    return { operation, bytes };
}
