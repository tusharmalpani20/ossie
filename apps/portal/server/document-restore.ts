import { retainedDraftAssets } from "./draft-media-references";
import { verifiedLibraryScreenshot } from "./document-screenshot";
import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { type Draft, type DraftKind, type DocumentDraft, type DocumentHistoryContext, type DemoHistoryContext, type DocumentRestoreReview, type DocumentRestoreStatus, type DocumentRestoreMedia, type DocumentRestoreOperation, type DocumentRestoreProposal } from "@ossie/shared";
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from "./core";
import { projectAccess } from "./projects";
import { unavailableContent, requiredDraftId } from "./content-validation";
import { readContentHistoryPoint } from "./document-history";
import { verifyDemoRestoreMedia } from "./demo-restore-media";
import { collaborationScratch } from "./collaboration-store";
import { protectMediaReference } from "./media-assets";
import { readMediaFile, type MediaStorage } from "./media-storage";
import { moveOperationId } from "./document-moves";
export type RestoreGuard = Omit<DocumentRestoreProposal, "confirmation">;
export function restoreProposal(body: Record<string, unknown>, confirmation = true): DocumentRestoreProposal {
  const fields = confirmation ? ["historyId", "expectedGeneration", "expectedRevision", "confirmation"] : ["historyId", "expectedGeneration", "expectedRevision"];
  if (Object.keys(body).length !== fields.length || Object.keys(body).some(key => !fields.includes(key)) || (confirmation && body.confirmation !== true))
    throw new ApiError(422, "Review and confirm the exact Draft restoration.");
  if (typeof body.historyId !== "string")
    throw new ApiError(422, "Choose a saved Draft point.");
  requiredDraftId(body.historyId);
  for (const key of ["expectedGeneration", "expectedRevision"])
    if (!Number.isSafeInteger(body[key]) || Number(body[key]) < 1)
      throw new ApiError(422, "Review the current Draft before restoring.");
  return { historyId: body.historyId, expectedGeneration: body.expectedGeneration as number, expectedRevision: body.expectedRevision as number, confirmation: true };
}
type RestoreRow = {
  id: string;
  projectId: string;
  organizationId: string;
  kind: DraftKind;
  title: string;
  revision: number;
  generation: number;
  encodedState: Uint8Array;
  schemaVersion: number;
  draftRevision: number;
  draftGeneration: number;
};
type OperationRow = {
  contentId: string | null;
  proposalDigest: string | null;
  operationId: string;
  sourceHistoryId: string;
  historyId: string;
  previousGeneration: number;
  previousRevision: number;
  generation: number;
  revision: number;
  createdAt: Date;
};
async function authority(tx: TransactionSQL, auth: Session, id: string, expectedKind?: DraftKind): Promise<RestoreRow> {
  if ((await tx `SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== "portal")
    throw new ApiError(401, "Sign in to continue.");
  const scope = (await tx `SELECT project_id::text FROM contents WHERE id=${id}`)[0];
  if (!scope)
    throw unavailableContent();
  try {
    await projectAccess(tx, auth, scope.project_id, true);
  }
  catch (error) {
    if (error instanceof ApiError && error.status === 404)
      throw unavailableContent();
    if (error instanceof ApiError && error.status === 403)
      throw new ApiError(403, "Only Organization Admins and Project Owners can restore this Draft.");
    throw error;
  }
  const rows = await tx `SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",c.kind,c.title,c.revision,c.generation,
  d.encoded_state AS "encodedState",d.schema_version AS "schemaVersion",d.revision AS "draftRevision",d.generation AS "draftGeneration"
  FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id} AND c.deleted_at IS NULL FOR UPDATE OF c,d`;
  const row = rows[0] as RestoreRow | undefined;
  if (!row || !["document", "demo"].includes(row.kind) || (expectedKind && row.kind !== expectedKind) || row.schemaVersion !== 1 || row.revision !== row.draftRevision || row.generation !== row.draftGeneration)
    throw unavailableContent();
  await assertCurrentSession(tx, auth);
  return row;
}
function restoreSnapshot(state: Uint8Array, kind: DraftKind) {
  try {
    const snapshot = collaborationScratch(new Uint8Array(state));
    if (snapshot.draft.kind !== kind)
      throw unavailableContent();
    return {...snapshot, draft: snapshot.draft};
  }
  catch {
    throw unavailableContent();
  }
}
function draft(state: Uint8Array, kind: DraftKind): Draft { return restoreSnapshot(state, kind).draft; }
function context(row: RestoreRow): DocumentHistoryContext | DemoHistoryContext {
  return { id: row.id, projectId: row.projectId, kind: row.kind, title: row.title, revision: row.revision, generation: row.generation };
}
async function verifyOriginals(tx: TransactionSQL, storage: MediaStorage, row: RestoreRow, sourceHistoryId: string, snapshot: ReturnType<typeof collaborationScratch>) {
  if (row.kind === "demo") return verifyDemoRestoreMedia(tx, storage, row.projectId, sourceHistoryId, snapshot);
  const requested = snapshot.draft;
  if (requested.kind !== "document") throw unavailableContent();
  const titles = new Map<string, string[]>();
  for (const record of snapshot.steps) {
    if (record.step.assetId === null) continue;
    titles.set(record.step.assetId, [...(titles.get(record.step.assetId) ?? []), record.step.title]);
  }
  const gifAssets = new Set(snapshot.gifs.map(record => record.gif.assetId));
  for (const record of snapshot.gifs) {
    const section = requested.sections.find(section => section.blocks.some(block => block.id === record.id));
    const label = section ? `GIF in ${section.title}` : 'Retained GIF';
    titles.set(record.gif.assetId, [...(titles.get(record.gif.assetId) ?? []), label]);
  }
  const missing: DocumentRestoreMedia["missing"] = [];
  // Read sequentially under the Project lock. Immutable retained originals use
  // their durable size, not today's potentially lowered upload allowance.
  for (const [assetId, stepTitles] of [...titles].sort(([a], [b]) => a.localeCompare(b))) {
    const assets = await tx `SELECT original_key,byte_size::float8 AS size,sha256 FROM media_assets a WHERE a.id=${assetId} AND a.project_id=${row.projectId}
   AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=a.id AND r.project_id=${row.projectId} AND r.reference_kind='history' AND r.reference_id=${sourceHistoryId}) FOR UPDATE OF a`;
    const asset = assets[0];
    let available = false;
    if (asset && Number.isSafeInteger(asset.size) && asset.size > 0 && /^[0-9a-f]{64}$/i.test(asset.sha256)) {
      try {
        const bytes = await readMediaFile(storage, asset.original_key, asset.size);
        available = bytes.byteLength === asset.size && createHash("sha256").update(bytes).digest("hex") === asset.sha256.toLowerCase();
        if (available && gifAssets.has(assetId)) {
          const verified = await verifiedLibraryScreenshot(tx, storage, row.projectId, assetId);
          available = verified.mimeType === "image/gif";
        }
      }
      catch { /* Saved Step/GIF locations identify the authorized recovery blocker. */ }
    }
    if (!available)
      missing.push({ assetId, stepTitles });
  }
  return { required: titles.size, available: titles.size - missing.length, missing };
}
async function operation(tx: TransactionSQL, auth: Session, operationId: string) {
  return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",source_history_id::text AS "sourceHistoryId",history_id::text AS "historyId",previous_generation AS "previousGeneration",previous_revision AS "previousRevision",generation,revision,created_at AS "createdAt" FROM document_restore_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow): DocumentRestoreOperation {
  return { operationId: row.operationId, sourceHistoryId: row.sourceHistoryId, historyId: row.historyId, previousGeneration: row.previousGeneration, previousRevision: row.previousRevision, generation: row.generation, revision: row.revision, createdAt: row.createdAt.toISOString() };
}
function digest(contentId: string, proposal: RestoreGuard) {
  return createHash("sha256").update(JSON.stringify({ contentId, historyId: proposal.historyId, expectedGeneration: proposal.expectedGeneration, expectedRevision: proposal.expectedRevision, confirmation: true })).digest("hex");
}
function match(prior: OperationRow | undefined, id: string, proposalDigest: string) {
  if (prior && !prior.contentId)
    throw new ApiError(410, "This restoration operation is no longer available.");
  if (prior && (prior.contentId !== id || prior.proposalDigest !== proposalDigest))
    throw new ApiError(409, "This operation has another restoration proposal. Check its exact saved outcome.");
}
async function outcome(row: RestoreRow, prior: OperationRow | undefined) { return { operation: prior ? receipt(prior) : null, content: context(row), draft: draft(row.encodedState, row.kind) }; }
export async function reviewContentRestore(db: SQL, storage: MediaStorage, auth: Session, id: string, historyId: string, assertOwner: () => Promise<void>, expectedKind?: DraftKind) {
  return authenticatedMutation(db, auth, async (tx) => {
    const row = await authority(tx, auth, id, expectedKind), source = await readContentHistoryPoint(tx, row, historyId, row.kind);
    const snapshot = restoreSnapshot(source.state, row.kind), requested = snapshot.draft, current = draft(row.encodedState, row.kind), media = await verifyOriginals(tx, storage, row, historyId, snapshot);
    await assertOwner();
    await assertCurrentSession(tx, auth);
    return { content: context(row), current, event: source.event, requested, media };
  });
}
export async function readContentRestore(db: SQL, auth: Session, id: string, operationId: string, guard: RestoreGuard, assertOwner: () => Promise<void>, expectedKind?: DraftKind) {
  return authenticatedMutation(db, auth, async (tx) => {
    const row = await authority(tx, auth, id, expectedKind), prior = await operation(tx, auth, operationId);
    match(prior, id, digest(id, guard));
    if (!prior)
      await readContentHistoryPoint(tx, row, guard.historyId, row.kind);
    const result = await outcome(row, prior);
    await assertOwner();
    await assertCurrentSession(tx, auth);
    return result;
  });
}
export async function commitContentRestore(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentRestoreProposal, assertOwner: () => Promise<void>, expectedKind?: DraftKind) {
  operationId = moveOperationId(operationId);
  return authenticatedMutation(db, auth, async (tx) => {
    await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-restore:${operationId}`},0))`;
    const row = await authority(tx, auth, id, expectedKind), prior = await operation(tx, auth, operationId);
    match(prior, id, digest(id, proposal));
    // Recovery precedes the old-generation comparison. The receipt describes
    // that commit; current state may already contain newer edits or restorations.
    if (prior) {
      const result = await outcome(row, prior);
      await assertOwner();
      await assertCurrentSession(tx, auth);
      return { ...result, recovered: true };
    }
    if (row.generation !== proposal.expectedGeneration || row.revision !== proposal.expectedRevision)
      throw new ApiError(409, "The current Draft changed. Review and confirm the comparison again.");
    if (row.generation >= 999999999 || row.revision >= 2147483647)
      throw new ApiError(503, "This Draft cannot be restored within the supported revision range.");
    const source = await readContentHistoryPoint(tx, row, proposal.historyId, row.kind), snapshot = restoreSnapshot(source.state, row.kind), requested = snapshot.draft;
    const media = await verifyOriginals(tx, storage, row, proposal.historyId, snapshot);
    if (media.missing.length)
      throw new ApiError(409, "Protected images are unavailable. Recover the recorded images before restoring this Draft.", undefined, { media });
    const generation = row.generation + 1, revision = row.revision + 1, state = Buffer.from(source.state), projection = JSON.stringify(requested);
    await tx `UPDATE contents SET title=${requested.title},summary=${requested.summary},editor_id=${auth.user_id},generation=${generation},revision=${revision},updated_at=clock_timestamp() WHERE id=${id}`;
    await tx `UPDATE content_drafts SET schema_version=1,generation=${generation},revision=${revision},encoded_state=${state},projection=${projection}::text::jsonb WHERE content_id=${id}`;
    const summary = { kind: row.kind, generation, revision, sourceHistoryId: proposal.historyId, sourceCreatedAt: source.event.createdAt, sourceGeneration: source.event.generation, sourceRevision: source.event.revision, previousGeneration: row.generation, previousRevision: row.revision };
    const auditId = (await tx `INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary) VALUES (${auth.user_id},${row.organizationId},${row.projectId},${id},'content.draft.restored',${JSON.stringify(summary)}::text::jsonb) RETURNING id::text`)[0].id as string;
    const historyId = (await tx `INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection) VALUES (${id},${row.projectId},${auth.user_id},${auditId},1,${generation},${revision},${state},${projection}::text::jsonb) RETURNING id::text`)[0].id as string;
    await tx `DELETE FROM media_references WHERE project_id=${row.projectId} AND reference_kind='draft' AND reference_id=${id}`;
    for (const assetId of retainedDraftAssets(snapshot)) {
      await protectMediaReference(tx, row.projectId, assetId, "draft", id);
      await protectMediaReference(tx, row.projectId, assetId, "history", historyId);
    }
    await tx `UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${row.projectId}`;
    await tx `INSERT INTO document_restore_operations(actor_id,operation_id,project_id,content_id,source_history_id,history_id,proposal_digest,previous_generation,previous_revision,generation,revision) VALUES (${auth.user_id},${operationId}::uuid,${row.projectId},${id},${proposal.historyId},${historyId},${digest(id, proposal)},${row.generation},${row.revision},${generation},${revision})`;
    const current = { ...row, title: requested.title, revision, generation, encodedState: state };
    const result = await outcome(current, await operation(tx, auth, operationId));
    await assertOwner();
    await assertCurrentSession(tx, auth);
    return { ...result, recovered: false };
  });
}
// Existing typed Document callers retain their kind boundary and response shape.
export async function reviewDocumentRestore(db: SQL, storage: MediaStorage, auth: Session, id: string, historyId: string, assertOwner: () => Promise<void>) {
  return await reviewContentRestore(db, storage, auth, id, historyId, assertOwner, "document") as DocumentRestoreReview;
}
export async function readDocumentRestore(db: SQL, auth: Session, id: string, operationId: string, guard: RestoreGuard, assertOwner: () => Promise<void>) {
  return await readContentRestore(db, auth, id, operationId, guard, assertOwner, "document") as DocumentRestoreStatus;
}
export async function commitDocumentRestore(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentRestoreProposal, assertOwner: () => Promise<void>) {
  return await commitContentRestore(db, storage, auth, id, operationId, proposal, assertOwner, "document") as DocumentRestoreStatus & { recovered: boolean };
}
