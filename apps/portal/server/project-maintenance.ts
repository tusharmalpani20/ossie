import { purgeProjectContents } from "./content-store";
import type { SQL } from "bun";
import { enqueueAssetFiles, tombstoneUploadOperations } from "./media-assets";
import { cleanupMediaFiles, type MediaStorage } from "./media-storage";
import { cleanupExpiredCaptures, purgeCaptureProject } from "./capture-maintenance";

export const PROJECT_PURGE_BATCH_SIZE = 25;

export async function purgeExpiredProjects(db: SQL, limit = PROJECT_PURGE_BATCH_SIZE) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > PROJECT_PURGE_BATCH_SIZE) throw new Error("Choose a purge batch of 1–25 Projects.");
  const candidates = await db`SELECT id::text,organization_id::text FROM projects WHERE deleted_at IS NOT NULL AND recovery_deadline<=clock_timestamp()
    ORDER BY recovery_deadline,id LIMIT ${limit}`;
  let purged = 0;
  let failed = 0;
  for (const candidate of candidates) {
    try {
      const removed = await db.begin(async tx => {
        // Maintenance has no actor session. Use the same Organization→Project
        // ordering as lifecycle writes and freshly recheck the deadline after waiting.
        await tx`SELECT id FROM organizations WHERE id=${candidate.organization_id} FOR UPDATE`;
        await tx`SELECT id FROM projects WHERE id=${candidate.id} FOR UPDATE`;
        const due = await tx`SELECT id FROM projects WHERE id=${candidate.id} AND deleted_at IS NOT NULL AND recovery_deadline<=clock_timestamp()`;
        if (!due[0]) return false;
        // Add every future owned/reference domain here deliberately. An unhandled
        // foreign key must fail and roll back cleanup, rather than silently cascade.
        await enqueueAssetFiles(tx, candidate.id);
        await purgeCaptureProject(tx, candidate.id);
        await purgeProjectContents(tx, candidate.id);
        await tombstoneUploadOperations(tx, candidate.id);
        await tx`DELETE FROM media_references WHERE project_id=${candidate.id}`;
        await tx`DELETE FROM media_assets WHERE project_id=${candidate.id}`;
        await tx`DELETE FROM project_memberships WHERE project_id=${candidate.id}`;
        await tx`UPDATE project_create_operations SET project_id=NULL,proposal=NULL WHERE project_id=${candidate.id}`;
        await tx`DELETE FROM audit_events WHERE project_id=${candidate.id}`;
        await tx`DELETE FROM projects WHERE id=${candidate.id}`;
        return true;
      });
      if (removed) purged++;
    } catch {
      failed++;
      // Do not log SQL, parameters, credentials or private Project identity.
      console.error("Project cleanup failed; retained for a later retry.");
    }
  }
  return { purged, failed };
}

export function startProjectMaintenance(db: SQL, storage?: MediaStorage) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await purgeExpiredProjects(db); await cleanupExpiredCaptures(db); if (storage) await cleanupMediaFiles(db, storage); }
    catch { console.error("Project cleanup scan failed; retrying at the next maintenance interval."); }
    finally { running = false; }
  };
  void run();
  const timer = setInterval(() => void run(), 60000);
  timer.unref();
  return () => clearInterval(timer);
}
