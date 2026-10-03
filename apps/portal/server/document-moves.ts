import { foreignContainingSectionEffect } from "./document-section-effects";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { decodeDraft, moveDocumentBlock, DocumentMoveConflict, type DocumentBlockPlacement, type DocumentBlockMove } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { requiredDraftId } from "./content-validation";
import { readContent } from "./content-store";
import { extensionDigest } from "./extension-protocol";
import { lockedDraft, collaborationScratch, persistCollaborationDraft } from "./collaboration-store";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function moveOperationId(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) throw new ApiError(422, "Use a valid Draft action UUID.");
  return value.toLowerCase();
}
export function moveGeneration(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > 999999999) throw new ApiError(422, "Use a valid Draft generation.");
  return Number(value);
}
function exactMoveFields(value: Record<string, unknown>, fields: string[]) {
  if (Object.keys(value).length !== fields.length || Object.keys(value).some(key=>!fields.includes(key)))
    throw new ApiError(422,"Submit the exact supported move fields.");
}
export function documentPlacement(value: unknown): DocumentBlockPlacement {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError(422,"Choose an exact Text position.");
  const p = value as Record<string,unknown>;
  exactMoveFields(p,["sectionId","previousBlockId","nextBlockId"]);
  requiredDraftId(String(p.sectionId));
  for (const key of ["previousBlockId","nextBlockId"]) if(p[key]!==null)requiredDraftId(String(p[key]));
  return {sectionId:p.sectionId as string,previousBlockId:p.previousBlockId as string|null,nextBlockId:p.nextBlockId as string|null};
}
export type MoveProposal = { generation: number; move: DocumentBlockMove; expectedRevision: number | null; expectedMoveOperationId: string | null };
export function moveProposal(body: Record<string, unknown>): MoveProposal {
  exactMoveFields(body, ["generation", "move", "expectedRevision", "expectedMoveOperationId"]);
  const generation = moveGeneration(body.generation);
  if (!body.move || typeof body.move !== "object" || Array.isArray(body.move)) throw new ApiError(422, "Choose an exact block destination.");
  const move = body.move as Record<string, unknown>;
  exactMoveFields(move, ["blockId", "source", "destination"]);
  requiredDraftId(String(move.blockId));
  const places = {source:documentPlacement(move.source),destination:documentPlacement(move.destination)};
  const normalized: DocumentBlockMove = {blockId: move.blockId as string,source:places.source!,destination:places.destination!};
  const revision = body.expectedRevision, operation = body.expectedMoveOperationId;
  if (Number.isSafeInteger(revision) && Number(revision) >= 1 && operation === null)
    return { generation, move: normalized, expectedRevision: Number(revision), expectedMoveOperationId: null };
  if (revision === null && typeof operation === "string")
    return { generation, move: normalized, expectedRevision: null, expectedMoveOperationId: moveOperationId(operation) };
  throw new ApiError(422, "Choose one revision or prior move guard.");
}
function samePlacement(a: DocumentBlockMove["source"], b: DocumentBlockMove["source"]) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}
const stale = () => new ApiError(409, "This block or destination changed. Review the current order before moving it.");
type MoveRow = { content_id: string|null; generation: number|null; block_id: string|null; proposal_digest: string|null;
  operationId: string; before: DocumentBlockMove["source"]|null; after: DocumentBlockMove["source"]|null; revision: number|null };
async function priorOperation(tx: TransactionSQL, auth: Session, operationId: string) {
  return (await tx`SELECT content_id::text,generation,block_id::text,proposal_digest,operation_id::text AS "operationId",
    before_placement AS before,after_placement AS after,revision FROM document_move_operations
    WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as MoveRow|undefined;
}
function publicOperation(row: MoveRow | undefined) {
  return row ? {operationId: row.operationId, blockId: row.block_id, before: row.before, after: row.after, revision: row.revision, generation: row.generation} : null;
}
async function outcome(tx: TransactionSQL, contentId: string, state: Uint8Array, operation: MoveRow | undefined) {
  return { operation: publicOperation(operation), content: await readContent(tx,contentId), draft: decodeDraft(state), stateBase64: Buffer.from(state).toString("base64") };
}
export async function readDocumentMove(db: SQL, auth: Session, contentId: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
  return authenticatedMutation(db, auth, async tx => {
    const row = await lockedDraft(tx,auth,contentId,generation);
    const operation = await priorOperation(tx,auth,operationId);
    if (operation && !operation.content_id) throw new ApiError(410,"This move operation is no longer available.");
    const matching = operation?.content_id === contentId && operation.generation === generation ? operation : undefined;
    const result = await outcome(tx,contentId,new Uint8Array(row.encoded_state),matching);
    await assertCurrentSession(tx,auth); await assertOwner(); return result;
  });
}
export async function commitDocumentMove(db: SQL, auth: Session, contentId: string, operationId: string, proposal: MoveProposal,
  roomRevision: number, assertOwner: () => Promise<void>) {
  return authenticatedMutation(db, auth, async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-move:${operationId}`},0))`;
    const prior = await priorOperation(tx,auth,operationId);
    if (prior && !prior.content_id) throw new ApiError(410,"This move operation is no longer available.");
    const row = await lockedDraft(tx,auth,contentId,proposal.generation);
    const digest = extensionDigest(JSON.stringify({contentId,...proposal}));
    if (prior) {
      if (prior.content_id !== contentId || prior.proposal_digest !== digest) throw new ApiError(409,"This operation has another move proposal. Check its saved outcome.");
      const result = await outcome(tx,contentId,new Uint8Array(row.encoded_state),prior);
      await assertCurrentSession(tx,auth); await assertOwner();
      return {...result,recovered:true,update:null};
    }
    if (row.revision !== roomRevision || row.kind !== "document") throw stale();
    if (proposal.expectedRevision !== null && row.revision !== proposal.expectedRevision) throw stale();
    // Chronological Undo may follow a newer own inverse. Guard the latest
    // current source; the shared helper still validates the exact destination.
    if (proposal.expectedMoveOperationId !== null) {
      const last = (await tx`SELECT actor_id::text,operation_id::text,after_placement,revision FROM document_move_operations
        WHERE content_id=${contentId} AND generation=${proposal.generation} AND block_id=${proposal.move.blockId}
        ORDER BY revision DESC LIMIT 1`)[0];
      if (!last || last.actor_id !== auth.user_id || last.operation_id !== proposal.expectedMoveOperationId
        || !samePlacement(last.after_placement,proposal.move.source)) throw stale();
      if(await foreignContainingSectionEffect(tx,contentId,proposal.generation,proposal.move.blockId,auth.user_id,last.revision))throw stale();
    }
    const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
    try {
      Y.applyUpdate(doc,previous.state);
      const vector = Y.encodeStateVector(doc);
      let moved: ReturnType<typeof moveDocumentBlock>;
      try { moved = moveDocumentBlock(doc,proposal.move,{}); }
      catch(error) { if(error instanceof DocumentMoveConflict)throw stale(); throw new ApiError(422,"This move proposal is invalid."); }
      const update = Y.encodeStateAsUpdate(doc,vector), current = collaborationScratch(Y.encodeStateAsUpdate(doc));
      const committed = await persistCollaborationDraft(tx,auth,contentId,proposal.generation,row,previous,current,"content.draft.block_moved",
        {blockId:proposal.move.blockId,before:moved.before,after:moved.after,fromPosition:moved.fromPosition,toPosition:moved.toPosition});
      if (!committed.changed) throw new ApiError(422,"Choose a different block position.");
      await tx`INSERT INTO document_move_operations(actor_id,operation_id,project_id,content_id,generation,block_id,proposal_digest,before_placement,after_placement,revision)
        VALUES (${auth.user_id},${operationId}::uuid,${row.project_id},${contentId},${proposal.generation},${proposal.move.blockId},${digest},
        ${JSON.stringify(moved.before)}::text::jsonb,${JSON.stringify(moved.after)}::text::jsonb,${committed.revision})`;
      const result = await outcome(tx,contentId,committed.state,await priorOperation(tx,auth,operationId));
      await assertCurrentSession(tx,auth); await assertOwner();
      return {...result,recovered:false,update};
    } finally { doc.destroy(); }
  });
}
