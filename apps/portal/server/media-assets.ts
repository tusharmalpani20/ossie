import type { TransactionSQL } from "bun";
import { ApiError } from "./core";

export const mediaSelect = `SELECT a.id::text,a.project_id::text AS "projectId",a.filename,a.title,a.alt_text AS "altText",
 a.mime_type AS "mimeType",a.width,a.height,a.byte_size::float8 AS "byteSize",a.source_type AS "sourceType",a.source_asset_id::text AS "sourceAssetId",
 (SELECT json_build_object('id',s.id::text,'title',s.title) FROM media_assets s WHERE s.id=a.source_asset_id AND s.project_id=a.project_id) AS source,a.revision,a.created_at AS "createdAt",
 json_build_object('id',u.id::text,'name',u.name) AS creator,
 (SELECT count(*)::int FROM media_references r WHERE r.asset_id=a.id) AS "usageCount"
 FROM media_assets a JOIN users u ON u.id=a.creator_id WHERE a.project_id=$1::ulid`;
export async function readAsset(tx: TransactionSQL, projectId: string, id: string) {
  const rows = await tx.unsafe(`${mediaSelect} AND a.id=$2::ulid`, [projectId, id]);
  if (!rows[0]) throw new ApiError(404, "This Media Asset is unavailable.");
  return rows[0];
}
export async function enqueueAssetFiles(tx: TransactionSQL, projectId: string, assetId?: string) {
  await tx.unsafe(`INSERT INTO media_file_cleanup(storage_key)
    SELECT original_key FROM media_assets WHERE project_id=$1::ulid ${assetId ? "AND id=$2::ulid" : ""}
    UNION SELECT thumbnail_key FROM media_assets WHERE project_id=$1::ulid ${assetId ? "AND id=$2::ulid" : ""}
    ON CONFLICT(storage_key) DO NOTHING`, assetId ? [projectId, assetId] : [projectId]);
}
export async function tombstoneUploadOperations(tx: TransactionSQL, projectId: string, assetId?: string) {
  await tx.unsafe(`UPDATE media_upload_operations SET project_id=NULL,asset_id=NULL,sha256=NULL,filename=NULL,duplicate=NULL
    WHERE project_id=$1::ulid ${assetId ? "AND asset_id=$2::ulid" : ""}`, assetId ? [projectId, assetId] : [projectId]);
}
export async function tombstoneStepScreenshotCaptureOperations(tx: TransactionSQL, projectId: string, assetId?: string) {
  // Keep actor/UUID identity so deletion cannot make an old acquisition replay as absent.
  await tx.unsafe(`UPDATE step_screenshot_capture_operations SET instance_id=NULL,origin=NULL,organization_id=NULL,
    project_id=NULL,content_id=NULL,generation=NULL,step_id=NULL,baseline_digest=NULL,causal_sequence=NULL,
    proposal_digest=NULL,sha256=NULL,asset_id=NULL,duplicate=NULL
    WHERE project_id=$1::ulid ${assetId ? "AND asset_id=$2::ulid" : ""}`, assetId ? [projectId, assetId] : [projectId]);
}
// Internal future Draft/history/Publication writers call this only within their
// authorized Session→Organization→Project transaction. Never expose client reference claims.
export async function protectMediaReference(tx: TransactionSQL, projectId: string, assetId: string, kind: "draft" | "history" | "publication", referenceId: string) {
  await tx`SELECT id FROM media_assets WHERE project_id=${projectId} AND id=${assetId} FOR UPDATE`;
  await readAsset(tx, projectId, assetId);
  await tx`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES (${assetId},${projectId},${kind},${referenceId}) ON CONFLICT DO NOTHING`;
}
