import { isDeepStrictEqual as equal } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { canonicalDemoHighlightSaveProposal, validateDemoHighlightSaveOperation, getDraftHighlightSave, editDraftHighlightSave, type DemoHighlightSaveProposal, type DemoHighlightSaveOperation, type DemoHighlightSaveStatus } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function demoHighlightSaveProposal(contentId: string, body: Record<string, unknown>): DemoHighlightSaveProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw Error();
        const { contentId: _, ...p } = JSON.parse(canonicalDemoHighlightSaveProposal({ contentId, ...body } as DemoHighlightSaveProposal & {
            contentId: string;
        }));
        return p;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Highlight Save fields.');
    }
}
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0];
    const row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== 'demo')
        throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string): Omit<DemoHighlightSaveStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoHighlightSaveOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    causalAnchor: string | null;
};
async function prior(tx: TransactionSQL, actor: string, uuid: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",highlight_id::text AS "highlightId",action,before_bundle AS "before",after_bundle AS "after",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",causal_anchor::text AS "causalAnchor" FROM demo_highlight_save_operations WHERE actor_id=${actor} AND operation_id=${uuid}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoHighlightSaveOperation { return validateDemoHighlightSaveOperation({ operationId: row.operationId, action: row.action, highlightId: row.highlightId, before: row.before, after: row.after, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision }); }
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
    if (saved && !saved.contentId)
        throw new ApiError(410, 'This Highlight Save operation is no longer available.');
    if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Highlight Save proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'These Highlight settings changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoHighlightSaveOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => { const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId); match(saved, id, generation); if (!saved && row.generation !== generation)
        throw conflict(); await finish(tx, auth, assertOwner); return { operation: saved ? receipt(saved) : null, ...current(row, id) }; });
}
export async function commitDemoHighlightSaveOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DemoHighlightSaveProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-highlight-save:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoHighlightSaveProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before saving Highlight settings in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc);
            let settings: import('@ossie/shared').DemoHighlightSave;
            try {
                settings = getDraftHighlightSave(doc, proposal.highlightId);
            }
            catch {
                throw conflict();
            }
            if (!equal(settings, proposal.before))
                throw conflict();
            if (proposal.action !== 'change') {
                const source = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!source || source.action !== 'change' || source.contentId !== id || source.generation !== proposal.generation || source.highlightId !== proposal.highlightId || !source.causalAnchor || !equal(proposal.before, proposal.action === 'undo' ? source.after : source.before) || !equal(proposal.after, proposal.action === 'undo' ? source.before : source.after))
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text FROM demo_highlight_save_operations WHERE content_id=${id} AND generation=${proposal.generation} AND highlight_id=${proposal.highlightId} ORDER BY revision DESC LIMIT 1`)[0];
                if (latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId)
                    throw conflict();
                if ((await tx `SELECT actor_id FROM demo_highlight_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND highlight_id=${proposal.highlightId} AND actor_id<>${auth.user_id} AND sequence>${source.causalAnchor}::bigint LIMIT 1`)[0])
                    throw conflict();
            }
            try {
                if (!editDraftHighlightSave(doc, proposal.highlightId, proposal.after, {})) throw conflict();
            } catch (error) {
                if (error instanceof ApiError) throw error;
                throw new ApiError(422, 'This Highlight Save is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector);
            const operation = proposal.action === 'change' ? 'content.draft.demo_highlight_saved' : proposal.action === 'undo' ? 'content.draft.demo_highlight_save_undone' : 'content.draft.demo_highlight_save_redone';
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { highlightId: proposal.highlightId, action: proposal.action, before: proposal.before, after: proposal.after });
            if (!committed.changed)
                throw conflict();
            // The lifecycle watermark already covers all six settings and retained parent effects.
            const anchor = proposal.action === 'change' ? (await tx `SELECT sequence::text FROM demo_highlight_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND highlight_id=${proposal.highlightId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (proposal.action === 'change' && !anchor)
                throw conflict();
            await tx `INSERT INTO demo_highlight_save_operations(actor_id,operation_id,project_id,content_id,generation,highlight_id,action,before_bundle,after_bundle,proposal_digest,revision,source_operation_id,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${proposal.highlightId},${proposal.action},${JSON.stringify(proposal.before)}::text::jsonb,${JSON.stringify(proposal.after)}::text::jsonb,${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
