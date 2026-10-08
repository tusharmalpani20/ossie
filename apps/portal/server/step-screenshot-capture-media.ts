import type { SQL, TransactionSQL } from 'bun';
import { validateStepScreenshotCaptureHint, validateStepScreenshotCaptureTarget, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess, projectAudit, readProject } from './projects';
import { ensureMediaRoot, newStorageKey, writeMediaFile, type MediaStorage } from './media-storage';
import { extensionDigest } from './extension-protocol';
import { stepScreenshotCaptureInput } from './step-screenshot-capture-input';
import { readStepScreenshotCaptureBearerTargetInTransaction } from './step-screenshot-capture-bearer-target';
import { captureReadNotAborted } from './capture-destination-source';

type Scope = { instanceId: string; origin: string; organizationId: string; projectId: string };
export type StepScreenshotCaptureOperation = Scope & { operationId: string; target: StepScreenshotCaptureTarget; assetId: string; duplicate: boolean; createdAt: string };
type OperationRow = Scope & { operationId: string; contentId: string; generation: number; stepId: string; baselineDigest: string; causalSequence: string; proposalDigest: string; sha256: string; assetId: string; duplicate: boolean; createdAt: Date };
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const sha = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
/** Digest only copied exact original scope/target plus decoded bytes, never page metadata. */
export function stepScreenshotCaptureProposalDigest(value: unknown): string {
  const keys = ['actorId', 'instanceId', 'origin', 'organizationId', 'projectId', 'target', 'sha256'];
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string'
      || !keys.includes(key) || Object.getOwnPropertyDescriptor(value, key)?.enumerable !== true
      || !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, 'value'))) throw new ApiError(422, 'Review the original screenshot proposal.');
  const input = value as Record<string, unknown>;
  if (!id(input.instanceId) || !sha(input.sha256)) throw new ApiError(422, 'Review the original screenshot proposal.');
  const hint = validateStepScreenshotCaptureHint({ version: 1, origin: input.origin, projectId: input.projectId,
    actorUserId: input.actorId, organizationId: input.organizationId, target: input.target },
    { origin: input.origin as string, projectId: input.projectId as string, actorUserId: input.actorId as string, organizationId: input.organizationId as string });
  if (!hint) throw new ApiError(422, 'Review the original screenshot proposal.');
  return extensionDigest(JSON.stringify({ actorId: hint.actorUserId, instanceId: input.instanceId, origin: hint.origin,
    organizationId: hint.organizationId, projectId: hint.projectId, target: hint.target, sha256: input.sha256 }));
}
async function operationLock(tx: TransactionSQL, auth: Session, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:step-screenshot-capture:${operationId}`},0))`;
  const session = (await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0];
  if (session?.kind !== 'extension') throw new ApiError(401, 'Sign in to this instance from the extension.');
  await assertCurrentSession(tx, auth);
}
async function operation(tx: TransactionSQL, auth: Session, operationId: string): Promise<OperationRow | undefined> {
  return (await tx`SELECT operation_id::text AS "operationId",instance_id::text AS "instanceId",origin,
    organization_id::text AS "organizationId",project_id::text AS "projectId",content_id::text AS "contentId",
    generation,step_id::text AS "stepId",baseline_digest AS "baselineDigest",causal_sequence::text AS "causalSequence",
    proposal_digest AS "proposalDigest",sha256,asset_id::text AS "assetId",duplicate,created_at AS "createdAt"
    FROM step_screenshot_capture_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow, scope: Scope, digest?: string): StepScreenshotCaptureOperation {
  if (!row.projectId) throw new ApiError(410, 'This screenshot operation is no longer available. Start a new operation.');
  if (row.instanceId !== scope.instanceId || row.origin !== scope.origin || row.organizationId !== scope.organizationId
    || row.projectId !== scope.projectId || digest !== undefined && row.proposalDigest !== digest)
    throw new ApiError(409, 'This operation belongs to another screenshot proposal. Check its original outcome.');
  const target = validateStepScreenshotCaptureTarget({ contentId: row.contentId, generation: row.generation, stepId: row.stepId,
    baselineDigest: row.baselineDigest, causalSequence: row.causalSequence });
  if (!target || !id(row.assetId) || typeof row.duplicate !== 'boolean' || !sha(row.proposalDigest) || !sha(row.sha256)
    || !(row.createdAt instanceof Date) || !Number.isFinite(row.createdAt.getTime())) throw new ApiError(503, 'The screenshot operation could not be checked.');
  return { operationId: row.operationId, ...scope, target, assetId: row.assetId, duplicate: row.duplicate, createdAt: row.createdAt.toISOString() };
}
async function finish(tx: TransactionSQL, auth: Session, signal: AbortSignal) {
  await assertCurrentSession(tx, auth); captureReadNotAborted(signal);
}
export async function readStepScreenshotCaptureOperation(db: SQL, auth: Session, projectId: string, operationId: string, instanceId: string, origin: string, signal: AbortSignal) {
  captureReadNotAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth, operationId);
    const project = await projectAccess(tx, auth, projectId);
    const row = await operation(tx, auth, operationId);
    const saved = row ? receipt(row, { instanceId, origin, projectId, organizationId: String(project.organizationId) }) : null;
    await finish(tx, auth, signal);
    return { operation: saved };
  });
}
export async function saveStepScreenshotCaptureOperation(db: SQL, storage: MediaStorage, request: Request, auth: Session, projectId: string, operationId: string, instanceId: string, origin: string) {
  captureReadNotAborted(request.signal);
  const keys = [newStorageKey(), newStorageKey()] as const;
  // Independent committed reservations survive rollback/crash; never nest a second pool transaction under session locks.
  await db.begin(async tx => { for (const key of keys) await tx`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`; });
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth, operationId);
    await readProject(tx, auth, projectId);
    const { target, image } = await stepScreenshotCaptureInput(request, storage);
    const project = await projectAccess(tx, auth, projectId);
    const scope = { instanceId, origin, projectId, organizationId: String(project.organizationId) };
    const digest = stepScreenshotCaptureProposalDigest({ ...scope, actorId: auth.user_id, target, sha256: image.sha256 });
    const prior = await operation(tx, auth, operationId);
    if (prior) {
      // Confirmed receipt recovery precedes target staleness, but never current Project/session authority.
      const saved = receipt(prior, scope, digest);
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
      await finish(tx, auth, request.signal);
      return { operation: saved, recovered: true };
    }
    await readStepScreenshotCaptureBearerTargetInTransaction(tx, auth, projectId, target, request.signal);
    const existing = (await tx`SELECT id::text FROM media_assets WHERE project_id=${projectId} AND sha256=${image.sha256} AND source_type IN ('upload','capture') FOR UPDATE`)[0];
    await finish(tx, auth, request.signal);
    let assetId: string;
    if (existing) {
      assetId = existing.id;
      await tx`UPDATE media_assets SET has_capture=true WHERE id=${assetId}`;
    } else {
      const reserved = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
      if (reserved.length !== 2) throw new ApiError(503, 'Screenshot storage could not be confirmed. Check its original outcome before retrying.');
      await ensureMediaRoot(storage);
      await finish(tx, auth, request.signal);
      await writeMediaFile(storage, keys[0], image.bytes);
      await finish(tx, auth, request.signal);
      await writeMediaFile(storage, keys[1], image.thumbnail);
      await finish(tx, auth, request.signal);
      assetId = (await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key,source_type,has_capture)
        VALUES (${projectId},${auth.user_id},${image.filename},${image.filename},${image.mimeType},${image.width},${image.height},${image.bytes.byteLength},${image.sha256},${keys[0]},${keys[1]},'capture',true) RETURNING id::text`)[0].id;
    }
    await tx`INSERT INTO step_screenshot_capture_operations(actor_id,operation_id,instance_id,origin,organization_id,project_id,content_id,generation,step_id,baseline_digest,causal_sequence,proposal_digest,sha256,asset_id,duplicate)
      VALUES (${auth.user_id},${operationId}::uuid,${instanceId},${origin},${scope.organizationId},${projectId},${target.contentId},${target.generation},${target.stepId},${target.baselineDigest},${target.causalSequence}::bigint,${digest},${image.sha256},${assetId},${!!existing})`;
    await projectAudit(tx, auth, project, 'media.captured', { operationId, contentId: target.contentId, stepId: target.stepId, assetId, duplicate: !!existing, byteSize: image.bytes.byteLength });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
    await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
    const saved = receipt((await operation(tx, auth, operationId))!, scope, digest);
    await finish(tx, auth, request.signal);
    return { operation: saved, recovered: false };
  });
}
