import type { SQL } from "bun";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { extensionDigest } from "./extension-protocol";
import { projectAudit, readProject } from "./projects";
import { ensureMediaRoot, newStorageKey, writeMediaFile, type MediaStorage } from "./media-storage";
import { captureMultipart } from "./capture-validation";
import { actionReceipt, captureAccess, captureOperationLock, expiredCapture, requireLiveCapture, unavailableCapture } from "./capture-store";

export async function saveCaptureAction(db: SQL, storage: MediaStorage, request: Request, auth: Session, sessionId: string, operationId: string, instanceId: string, origin: string) {
  const keys = [newStorageKey(), newStorageKey()];
  // Reserve durably before the long transaction; nested pool transactions while
  // several uploads hold session locks can exhaust every connection.
  await db.begin(async tx => { for (const key of keys) await tx`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`; });
  return await authenticatedMutation(db, auth, async tx => {
    await captureOperationLock(tx, auth.user_id, operationId, "action");
    await assertCurrentSession(tx, auth);
    const scope = await tx`SELECT project_id::text FROM capture_sessions WHERE id=${sessionId} AND actor_id=${auth.user_id} AND instance_id=${instanceId} AND origin=${origin}`;
    if (!scope[0]) throw unavailableCapture();
    await readProject(tx, auth, scope[0].project_id);
    // Session/actor operation locks serialize outcome checks across logins.
    // Consume and decode the complete image before taking tenant locks.
    const { metadata, image } = await captureMultipart(request, storage);
    const proposalDigest = extensionDigest(JSON.stringify({ sessionId, metadata, image: { sha256: image.sha256, filename: image.filename, mimeType: image.mimeType } }));
    const { project, captureSession } = await captureAccess(tx, auth, sessionId, instanceId, origin);
    await requireLiveCapture(tx, sessionId);
    const prior = await tx`SELECT project_id::text,session_id::text,action_id::text,proposal_digest FROM capture_action_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
    if (prior[0]) {
      if (!prior[0].action_id) throw expiredCapture();
      if (prior[0].session_id !== sessionId || prior[0].proposal_digest !== proposalDigest) throw new ApiError(409, "This action operation already has another proposal. Check its saved outcome.");
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
      await assertCurrentSession(tx, auth);
      await requireLiveCapture(tx, sessionId);
      const receipt = await actionReceipt(tx, prior[0].action_id);
      await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
      return { ...receipt, recovered: true };
    }
    if (captureSession.state !== "active") throw new ApiError(409, "This Capture Session cannot accept a new action.", undefined, { captureSession });
    const duplicates = await tx`SELECT id::text FROM media_assets WHERE project_id=${project.id} AND sha256=${image.sha256} AND source_type IN ('upload','capture') FOR UPDATE`;
    await assertCurrentSession(tx, auth);
    await requireLiveCapture(tx, sessionId);
    let assetId: string;
    if (duplicates[0]) {
      assetId = duplicates[0].id;
      await tx`UPDATE media_assets SET has_capture=true WHERE id=${assetId}`;
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
    } else {
      const reservations = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
      if (reservations.length !== 2) throw new ApiError(503, "Capture storage could not be confirmed. Check the original action before retrying.");
      await ensureMediaRoot(storage);
      await assertCurrentSession(tx, auth);
      await requireLiveCapture(tx, sessionId);
      await writeMediaFile(storage, keys[0]!, image.bytes); await writeMediaFile(storage, keys[1]!, image.thumbnail);
      await assertCurrentSession(tx, auth);
      await requireLiveCapture(tx, sessionId);
      const assets = await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key,source_type,has_capture)
        VALUES (${project.id},${auth.user_id},${image.filename},${image.filename},${image.mimeType},${image.width},${image.height},${image.bytes.byteLength},${image.sha256},${keys[0]},${keys[1]},'capture',true) RETURNING id::text`;
      assetId = assets[0].id;
      await projectAudit(tx, auth, project, "media.captured", { assetId, byteSize: image.bytes.byteLength });
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
    }
    await assertCurrentSession(tx, auth);
    // The write itself checks the deadline, including elapsed decoding/fsync time.
    const updated = await tx`UPDATE capture_sessions SET confirmed_count=confirmed_count+1,revision=revision+1,updated_at=clock_timestamp()
      WHERE id=${sessionId} AND state='active' AND recovery_deadline>clock_timestamp() RETURNING confirmed_count AS sequence`;
    if (!updated[0]) throw expiredCapture();
    const actions = await tx`INSERT INTO capture_actions(session_id,project_id,sequence,asset_id,instruction,page_title,source_url,viewport_width,viewport_height,click_x,click_y,target_tag,target_role,captured_at)
      VALUES (${sessionId},${project.id},${updated[0].sequence},${assetId},${metadata.instruction},${metadata.pageTitle},${metadata.sourceUrl},${metadata.viewport.width},${metadata.viewport.height},${metadata.click.x},${metadata.click.y},${metadata.target.tag},${metadata.target.role},${metadata.capturedAt}) RETURNING id::text`;
    await tx`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES (${assetId},${project.id},'capture',${sessionId}) ON CONFLICT DO NOTHING`;
    await tx`INSERT INTO capture_action_operations(actor_id,operation_id,project_id,session_id,action_id,proposal_digest)
      VALUES (${auth.user_id},${operationId},${project.id},${sessionId},${actions[0].id},${proposalDigest})`;
    await projectAudit(tx, auth, project, "capture.action.saved", { captureSessionId: sessionId, actionId: actions[0].id, assetId, sequence: updated[0].sequence });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${project.id}`;
    await assertCurrentSession(tx, auth);
    await requireLiveCapture(tx, sessionId);
    const receipt = await actionReceipt(tx, actions[0].id);
    await assertCurrentSession(tx, auth); await requireLiveCapture(tx, sessionId);
    return receipt;
  });
}
