import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, audit, authenticatedMutation, requirePortalOrigin, type Session } from "./core";
import { projectAccess, readProject } from "./projects";
import { readAsset } from "./media-assets";
import { decodeMediaImage } from "./media-image";
import { ensureMediaRoot, newStorageKey, writeMediaFile, type MediaStorage } from "./media-storage";

export const uploadOperationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function decode(request: Request, storage: MediaStorage, origin?: string) {
  requirePortalOrigin(request, origin);
  const mimeType = request.headers.get("content-type")?.split(";")[0]?.trim();
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mimeType || "")) throw new ApiError(415, "Upload PNG, JPEG, WebP, or GIF images.");
  const filename = new URL(request.url).searchParams.get("filename")?.trim() || "";
  if (!filename || filename.length > 255 || /[\x00-\x1f\x7f]/.test(filename)) throw new ApiError(422, "Choose a valid image filename.", { filename: "Use a filename of 1–255 characters without control characters." });
  const length = request.headers.get("content-length");
  if (length && Number(length) > storage.maxFileBytes) throw new ApiError(413, "This image exceeds the deployment upload limit.");
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > storage.maxFileBytes) { await reader.cancel(); throw new ApiError(413, "This image exceeds the deployment upload limit."); }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks, size);
  return await decodeMediaImage(bytes, mimeType!, filename);
}

export async function reserveMediaUploadFiles(db: SQL) {
  // Commit reservations before the write transaction so rollback leaves files recoverable.
  const keys = [newStorageKey(), newStorageKey()] as const;
  await db.begin(async tx => {
    for (const key of keys) await tx`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`;
  });
  return keys;
}

type UploadKeys = Awaited<ReturnType<typeof reserveMediaUploadFiles>>;
export async function releaseMediaUploadFiles(tx: TransactionSQL, keys: UploadKeys) {
  await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
}

/** Persist an already decoded image under the caller's native Project lock. */
export async function storeMediaUpload(
  tx: TransactionSQL, storage: MediaStorage, keys: UploadKeys,
  project: { id: string; organizationId: string },
  actor: { userId: string; assertCurrent(): Promise<void> },
  decoded: Awaited<ReturnType<typeof decodeMediaImage>>,
) {
  const projectId = project.id;
  const [duplicate] = await tx`SELECT id::text FROM media_assets WHERE project_id=${projectId}
    AND sha256=${decoded.sha256} AND source_type IN ('upload','capture')`;
  if (duplicate) {
    return { assetId: duplicate.id as string, duplicate: true };
  }
  const reserved = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
  // The cleanup worker may have consumed a reservation before we acquired these locks.
  if (reserved.length !== keys.length) throw new ApiError(503, "Image storage could not be confirmed. Check upload status before retrying.");
  await ensureMediaRoot(storage);
  await actor.assertCurrent();
  await writeMediaFile(storage, keys[0], decoded.bytes);
  await writeMediaFile(storage, keys[1], decoded.thumbnail);
  await actor.assertCurrent();
  const [asset] = await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${projectId},${actor.userId},${decoded.filename},${decoded.filename},${decoded.mimeType},${decoded.width},${decoded.height},${decoded.bytes.byteLength},${decoded.sha256},${keys[0]},${keys[1]}) RETURNING id::text`;
  const assetId = asset.id as string;
  await audit(tx, actor.userId, project.organizationId, projectId, "media.uploaded",
    { assetId, filename: decoded.filename, byteSize: decoded.bytes.byteLength }, projectId);
  await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
  return { assetId, duplicate: false };
}

export async function saveUpload(db: SQL, storage: MediaStorage, request: Request, auth: Session, projectId: string, operationId: string, origin?: string) {
  requirePortalOrigin(request, origin);
  const keys = await reserveMediaUploadFiles(db);
  return await authenticatedMutation(db, auth, async tx => {
    // Operations belong to the actor, across all their sessions. Status uses
    // this same Session→operation→Organization→Project order.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:media:${operationId}`},0))`;
    await assertCurrentSession(tx, auth);
    // Keep the actor session locked through body consumption and decoding so
    // recovery cannot confirm absence while an earlier request can still save.
    // Tenant locks are acquired only after decoding and authority is checked again.
    await readProject(tx, auth, projectId);
    const decoded = await decode(request, storage, origin);
    const project = await projectAccess(tx, auth, projectId);
    const prior = await tx`SELECT project_id::text,asset_id::text,sha256,filename,duplicate FROM media_upload_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
    if (prior[0]) {
      if (!prior[0].asset_id) throw new ApiError(410, "This upload operation is no longer available. Start a new operation.");
      if (prior[0].project_id !== projectId || prior[0].sha256 !== decoded.sha256 || prior[0].filename !== decoded.filename) throw new ApiError(409, "This operation was already used for another image. Check its status before retrying.");
      await releaseMediaUploadFiles(tx, keys);
      await assertCurrentSession(tx, auth);
      return { asset: await readAsset(tx, projectId, prior[0].asset_id), duplicate: prior[0].duplicate, status: 200 };
    }
    const stored = await storeMediaUpload(tx, storage, keys, { id: projectId, organizationId: project.organizationId }, {
      userId: auth.user_id, assertCurrent: () => assertCurrentSession(tx, auth),
    }, decoded);
    await tx`INSERT INTO media_upload_operations(actor_id,operation_id,project_id,asset_id,sha256,filename,duplicate)
      VALUES (${auth.user_id},${operationId},${projectId},${stored.assetId},${decoded.sha256},${decoded.filename},${stored.duplicate})`;
    await releaseMediaUploadFiles(tx, keys);
    await assertCurrentSession(tx, auth);
    return { asset: await readAsset(tx, projectId, stored.assetId), duplicate: stored.duplicate, status: stored.duplicate ? 200 : 201 };
  });
}
