import type { SQL, TransactionSQL } from "bun";
import { enqueueAssetFiles, tombstoneUploadOperations } from "./media-assets";
import { audit } from "./core";

export async function releaseCaptureReferences(tx: TransactionSQL, sessionId: string) {
  await tx`DELETE FROM media_references WHERE reference_kind='capture' AND reference_id=${sessionId}`;
}
export async function tombstoneCaptureOperations(tx: TransactionSQL, projectId: string, sessionId?: string) {
  const clause = sessionId ? " AND session_id=$2::ulid" : "";
  const values = sessionId ? [projectId, sessionId] : [projectId];
  await tx.unsafe(`UPDATE capture_create_operations SET project_id=NULL,session_id=NULL,proposal_digest=NULL WHERE project_id=$1::ulid${clause}`, values);
  await tx.unsafe(`UPDATE capture_action_operations SET project_id=NULL,session_id=NULL,action_id=NULL,proposal_digest=NULL WHERE project_id=$1::ulid${clause}`, values);
  await tombstoneCaptureRedactions(tx, projectId, sessionId);
}
async function tombstoneCaptureRedactions(tx: TransactionSQL, projectId: string, sessionId?: string) {
  const clause = sessionId ? ' AND session_id=$2::ulid' : '';
  await tx.unsafe(`UPDATE capture_redaction_operations SET project_id=NULL,session_id=NULL,action_id=NULL,source_asset_id=NULL,
    asset_id=NULL,proposal_digest=NULL,width=NULL,height=NULL WHERE project_id=$1::ulid${clause}`, sessionId ? [projectId,sessionId] : [projectId]);
}
export async function detachCaptureAssets(tx: TransactionSQL, projectId: string, assetId?: string) {
  const clause = assetId ? " AND asset_id=$2::ulid" : "";
  const values = assetId ? [projectId, assetId] : [projectId];
  // Resumable captures are already blocked by the protected-reference ledger.
  // Explicit deletion of an unprotected image keeps its discarded source event,
  // but cannot leave an operation receipt implying the original bytes still exist.
  await tx.unsafe(`UPDATE capture_action_operations SET project_id=NULL,session_id=NULL,action_id=NULL,proposal_digest=NULL
    WHERE action_id IN (SELECT id FROM capture_actions WHERE project_id=$1::ulid${clause})`, values);
  await tx.unsafe(`UPDATE capture_actions SET asset_id=NULL WHERE project_id=$1::ulid${clause}`, values);
  await tx.unsafe(`UPDATE capture_redaction_operations SET project_id=NULL,session_id=NULL,action_id=NULL,source_asset_id=NULL,
    asset_id=NULL,proposal_digest=NULL,width=NULL,height=NULL WHERE project_id=$1::ulid${assetId ? ' AND (source_asset_id=$2::ulid OR asset_id=$2::ulid)' : ''}`, values);
  await tx.unsafe(`DELETE FROM capture_derivative_assets WHERE project_id=$1::ulid${clause}`, values);
}

async function expiredCaptureAssets(tx: TransactionSQL, sessionId: string, limit: number) {
  // The association outlives private operation receipts across bounded retries.
  // Never sweep an unrelated derivative or an image retained by another use.
  return tx`SELECT a.id::text FROM media_assets a JOIN (
    SELECT asset_id FROM capture_actions WHERE session_id=${sessionId} AND asset_id IS NOT NULL
    UNION SELECT asset_id FROM capture_derivative_assets WHERE session_id=${sessionId}
   ) captured ON captured.asset_id=a.id WHERE a.source_type IN ('capture','derivative')
   AND NOT EXISTS(SELECT 1 FROM media_references refs WHERE refs.asset_id=a.id)
   AND NOT EXISTS(SELECT 1 FROM media_upload_operations manual WHERE manual.asset_id=a.id)
   -- A separately confirmed one-shot acquisition is a Library use, not resumable workflow staging.
   AND NOT EXISTS(SELECT 1 FROM step_screenshot_capture_operations screenshot WHERE screenshot.asset_id=a.id)
   ORDER BY a.id::text LIMIT ${limit}`;
}
export async function purgeCaptureProject(tx: TransactionSQL, projectId: string) {
  await tx`UPDATE capture_finish_operations SET project_id=NULL,session_id=NULL,content_id=NULL,proposal_digest=NULL,batch_source=NULL WHERE project_id=${projectId}`;
  await tombstoneCaptureOperations(tx, projectId);
  await tx`DELETE FROM media_references WHERE project_id=${projectId} AND reference_kind='capture'`;
  await tx`DELETE FROM capture_actions WHERE project_id=${projectId}`;
  await tx`DELETE FROM capture_sessions WHERE project_id=${projectId}`;
}

export async function cleanupExpiredCaptures(db: SQL, limit = 25) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) throw new Error("Choose a capture cleanup batch of 1–25.");
  const due = await db`SELECT id::text,project_id::text,organization_id::text FROM capture_sessions WHERE recovery_deadline<=clock_timestamp()
    AND (state<>'finished' OR cleanup_attempted_at IS NULL OR EXISTS(SELECT 1 FROM capture_actions WHERE session_id=capture_sessions.id)
      OR EXISTS(SELECT 1 FROM capture_derivative_assets WHERE session_id=capture_sessions.id))
    ORDER BY cleanup_attempted_at NULLS FIRST,recovery_deadline,id LIMIT ${limit}`;
  let expired = 0; let removedAssets = 0; let failed = 0;
  for (const session of due) {
    try {
      const result = await db.begin(async tx => {
        // Worker never acquires actor operation locks: uploads acquire them
        // before Organization, so acquiring them here would invert that order.
        await tx`SELECT id FROM organizations WHERE id=${session.organization_id} FOR UPDATE`;
        await tx`SELECT id FROM projects WHERE id=${session.project_id} FOR UPDATE`;
        await tx`SELECT id FROM capture_sessions WHERE id=${session.id} FOR UPDATE`;
        const current = await tx`SELECT state,actor_id::text,started_at FROM capture_sessions WHERE id=${session.id} AND recovery_deadline<=clock_timestamp()`;
        if (!current[0]) return null;
        const finished = current[0].state === "finished";
        await tx`UPDATE capture_sessions SET state=CASE WHEN state='finished' THEN state ELSE 'expired' END,
          revision=revision+CASE WHEN state IN ('expired','finished') THEN 0 ELSE 1 END,
          frozen_destination=CASE WHEN state='finished' THEN frozen_destination ELSE NULL END,cleanup_attempted_at=clock_timestamp() WHERE id=${session.id}`;
        await releaseCaptureReferences(tx, session.id);
        if (finished) {
          // Keep the minimal finished/create receipt while content lives. Only
          // staging action identities lose their private result at the deadline.
          await tx`UPDATE capture_action_operations SET project_id=NULL,session_id=NULL,action_id=NULL,proposal_digest=NULL WHERE session_id=${session.id}`;
          await tombstoneCaptureRedactions(tx, session.project_id, session.id);
        } else await tombstoneCaptureOperations(tx, session.project_id, session.id);
        // Immediately erase private event metadata while identities/asset links
        // remain only for bounded retryable cleanup. Expired events are not read.
        if (current[0].state !== "expired") await tx`UPDATE capture_actions SET instruction='Expired capture',page_title='',source_url=NULL,viewport_width=1,viewport_height=1,
          click_x=0,click_y=0,target_tag='other',target_role=NULL,captured_at=${current[0].started_at} WHERE session_id=${session.id}`;
        const assets = await expiredCaptureAssets(tx, session.id, 25);
        for (const asset of assets) {
          await enqueueAssetFiles(tx, session.project_id, asset.id);
          await detachCaptureAssets(tx, session.project_id, asset.id);
          await tombstoneUploadOperations(tx, session.project_id, asset.id);
          await tx`DELETE FROM media_assets WHERE id=${asset.id}`;
        }
        // Retain only expired session/asset cleanup identities while further
        // bounded batches have eligible assets; private metadata is already gone.
        const remaining = await expiredCaptureAssets(tx, session.id, 1);
        if (!remaining[0]) {
          await tx`DELETE FROM capture_derivative_assets WHERE session_id=${session.id}`;
          await tx`DELETE FROM capture_actions WHERE session_id=${session.id}`;
          if (!finished) await tx`DELETE FROM capture_sessions WHERE id=${session.id}`;
        }
        await audit(tx, current[0].actor_id, session.organization_id, session.id, "capture.retention.cleaned",
          { automatic: true, reason: "30-day retention", expired: current[0].state !== "expired" && !finished, removedAssetIds: assets.map((asset: { id: string }) => asset.id) }, session.project_id);
        await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${session.project_id}`;
        return { expired: current[0].state !== "expired" && !finished, removedAssets: assets.length };
      });
      if (result) { if (result.expired) expired++; removedAssets += result.removedAssets; }
    } catch {
      failed++;
      console.error("Capture cleanup failed; retained for a later retry.");
      // Rotate a failed candidate without exposing any private source details.
      try { await db`UPDATE capture_sessions SET cleanup_attempted_at=clock_timestamp() WHERE id=${session.id}`; } catch { /* Retry next bounded scan. */ }
    }
  }
  return { expired, removedAssets, failed };
}
