import type { SQL, TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import { canonicalCaptureRedactionProposal, DraftValidationError, type CaptureRedactionOperation } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, requiredId, type Session } from './core';
import { captureAccess, expiredCapture, requireLiveCapture, unavailableCapture } from './capture-store';
import { captureOperationPattern, exactFields } from './capture-validation';
import { finishBody } from './content-validation';
import { extensionDigest } from './extension-protocol';
import { renderRedaction } from './media-redaction';
import { ensureMediaRoot, newStorageKey, readMediaFile, writeMediaFile, type MediaStorage } from './media-storage';
import { projectAudit, readProject } from './projects';

type ReceiptRow = CaptureRedactionOperation & { projectId: string | null };
async function operation(tx: TransactionSQL, actorId: string, operationId: string): Promise<ReceiptRow | undefined> {
 return (await tx`SELECT operation_id::text AS "operationId",project_id::text AS "projectId",session_id::text AS "captureSessionId",
  action_id::text AS "actionId",source_asset_id::text AS "sourceAssetId",asset_id::text AS "assetId",proposal_digest AS "proposalDigest",
  width,height,created_at AS "createdAt" FROM capture_redaction_operations WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0];
}
function receipt(row: ReceiptRow): CaptureRedactionOperation {
 const { projectId: _projectId, ...value } = row;
 return { ...value, createdAt: new Date(row.createdAt).toISOString() };
}
function match(row: ReceiptRow | undefined, sessionId: string, actionId: string, sourceAssetId: string, digest: string) {
 if (!row) return;
 if (!row.projectId) throw expiredCapture();
 if (row.captureSessionId !== sessionId || row.actionId !== actionId || row.sourceAssetId !== sourceAssetId || row.proposalDigest !== digest)
  throw new ApiError(409, 'This redaction operation already has another proposal. Check its saved outcome.');
}
async function lockOperation(tx: TransactionSQL, actorId: string, operationId: string) {
 await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:capture-redaction:${operationId}`},0))`;
}
async function confirmedSource(tx: TransactionSQL, projectId: string, sessionId: string, actionId: string, sourceAssetId: string) {
 const row = (await tx`SELECT m.width,m.height,m.original_key,m.byte_size::float8 AS size,m.sha256,m.alt_text
  FROM capture_actions a JOIN media_assets m ON m.id=a.asset_id AND m.project_id=a.project_id
  WHERE a.id=${actionId} AND a.session_id=${sessionId} AND a.project_id=${projectId} AND a.asset_id=${sourceAssetId}
   AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=m.id AND r.project_id=${projectId}
    AND r.reference_kind='capture' AND r.reference_id=${sessionId}) FOR UPDATE OF m`)[0];
 if (!row) throw unavailableCapture();
 return row;
}

/** Actor/session/action ownership is checked before any retained private image is read. */
export async function captureRedactionRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session,
 instanceId: string, origin: string): Promise<Response | null> {
 const url = new URL(request.url);
 const route = /^\/api\/extension\/capture-sessions\/([^/]+)\/redactions\/([^/]+)$/.exec(url.pathname);
 if (!route) return null;
 const sessionId = requiredId(route[1]!), operationId = route[2]!.toLowerCase();
 if (!captureOperationPattern.test(operationId) || !['POST', 'GET'].includes(request.method)) throw unavailableCapture();
 const interrupted = () => { if (request.signal.aborted) throw new ApiError(408, 'The review was interrupted. Check its saved outcome.'); };
 const respond = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
 if (request.method === 'GET') {
  if ([...url.searchParams.keys()].length !== 3 || [...url.searchParams.keys()].some(key => !['actionId','sourceAssetId','proposalDigest'].includes(key)))
   throw unavailableCapture();
  const actionId = requiredId(url.searchParams.get('actionId') || ''), sourceAssetId = requiredId(url.searchParams.get('sourceAssetId') || '');
  const digest = url.searchParams.get('proposalDigest') || '';
  if (!/^[0-9a-f]{64}$/.test(digest)) throw unavailableCapture();
  return respond(await authenticatedMutation(db, auth, async tx => {
   await lockOperation(tx, auth.user_id, operationId);
   await captureAccess(tx, auth, sessionId, instanceId, origin);
   await requireLiveCapture(tx, sessionId);
   const prior = await operation(tx, auth.user_id, operationId);
   match(prior, sessionId, actionId, sourceAssetId, digest);
   if (!prior) {
    const source = (await tx`SELECT id FROM capture_actions WHERE id=${actionId} AND session_id=${sessionId} AND asset_id=${sourceAssetId}`)[0];
    if (!source) throw unavailableCapture();
   }
   interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
   return { operation: prior ? receipt(prior) : null };
  }));
 }
 const keys = [newStorageKey(), newStorageKey()];
 // Reservations survive rollback/crash; never acquire another pool transaction
 // after holding the actor/tenant locks during a long render or fsync.
 await db.begin(async tx => { for (const key of keys) await tx`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`; });
 const outcome = await authenticatedMutation(db, auth, async tx => {
  await lockOperation(tx, auth.user_id, operationId);
  // Check must wait behind the original attempt while its body is arriving,
  // not report absence before that attempt acquires its actor/UUID lock.
  // Match upload admission: authorize scope, read bounded JSON, then take tenant locks.
  const scope = (await tx`SELECT project_id::text FROM capture_sessions
   WHERE id=${sessionId} AND actor_id=${auth.user_id} AND instance_id=${instanceId} AND origin=${origin}`)[0];
  if (!scope) throw unavailableCapture();
  await readProject(tx, auth, scope.project_id);
  const raw = await finishBody(request, 16384);
  exactFields(raw, ['actionId','sourceAssetId','region','confirmation']);
  let canonical: string;
  try { canonical = canonicalCaptureRedactionProposal({ ...raw, captureSessionId: sessionId } as never); }
  catch (error) { if (error instanceof DraftValidationError) throw new ApiError(422, 'Review a valid source image and redaction region, then confirm.'); throw error; }
  const proposal = JSON.parse(canonical), digest = extensionDigest(canonical);
  const { project, captureSession } = await captureAccess(tx, auth, sessionId, instanceId, origin);
  await requireLiveCapture(tx, sessionId);
  const prior = await operation(tx, auth.user_id, operationId);
  match(prior, sessionId, proposal.actionId, proposal.sourceAssetId, digest);
  if (prior) {
   await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
   interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
   return { operation: receipt(prior), recovered: true };
  }
  if (!['active','paused'].includes(captureSession.state)) throw new ApiError(409, 'This Capture Session cannot create a redacted copy.');
  const source = await confirmedSource(tx, project.id, sessionId, proposal.actionId, proposal.sourceAssetId);
  const unavailable = () => new ApiError(409, 'This confirmed capture image is unavailable. Recover its original before redacting.');
  if (!Number.isSafeInteger(source.size) || source.size < 1 || !/^[0-9a-f]{64}$/.test(source.sha256)) throw unavailable();
  let bytes: Buffer;
  try { bytes = await readMediaFile(storage, source.original_key, source.size); } catch { throw unavailable(); }
  if (bytes.length !== source.size || createHash('sha256').update(bytes).digest('hex') !== source.sha256) throw unavailable();
  interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
  const rendered = await renderRedaction(bytes, proposal.region, storage.maxFileBytes);
  if (rendered.width !== source.width || rendered.height !== source.height) throw unavailable();
  const reserved = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
  if (reserved.length !== 2) throw new ApiError(503, 'Image storage could not be confirmed. Check this redaction before retrying.');
  interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
  await ensureMediaRoot(storage);
  await writeMediaFile(storage, keys[0]!, rendered.bytes); await writeMediaFile(storage, keys[1]!, rendered.thumbnail);
  interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
  const filename = `redacted-${proposal.actionId}.${rendered.mimeType === 'image/png' ? 'png' : 'webp'}`;
  const assetId = (await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,alt_text,mime_type,width,height,byte_size,sha256,
   original_key,thumbnail_key,source_type,source_asset_id,has_capture)
   VALUES(${project.id},${auth.user_id},${filename},'Redacted screenshot',${source.alt_text},${rendered.mimeType},${rendered.width},${rendered.height},
    ${rendered.bytes.length},${rendered.sha256},${keys[0]},${keys[1]},'derivative',${proposal.sourceAssetId},true) RETURNING id::text`)[0].id;
  await tx`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES(${assetId},${project.id},'capture',${sessionId})`;
  await tx`INSERT INTO capture_derivative_assets(session_id,project_id,asset_id) VALUES(${sessionId},${project.id},${assetId})`;
  await tx`INSERT INTO capture_redaction_operations(actor_id,operation_id,project_id,session_id,action_id,source_asset_id,asset_id,proposal_digest,width,height)
   VALUES(${auth.user_id},${operationId}::uuid,${project.id},${sessionId},${proposal.actionId},${proposal.sourceAssetId},${assetId},${digest},${rendered.width},${rendered.height})`;
  await projectAudit(tx, auth, project, 'capture.image.redacted', { captureSessionId: sessionId, actionId: proposal.actionId,
   sourceAssetId: proposal.sourceAssetId, derivativeAssetId: assetId, region: proposal.region });
  await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${project.id}`;
  await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
  interrupted(); await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
  return { operation: receipt((await operation(tx, auth.user_id, operationId))!), recovered: false };
 });
 return respond(outcome, outcome.recovered ? 200 : 201);
}
