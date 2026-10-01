import type { SQL } from "bun";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { ApiError, assertCurrentSession, authenticatedMutation, requirePortalOrigin, type Session } from "./core";
import { projectAccess, projectAudit, readProject } from "./projects";
import { readAsset } from "./media-assets";
import { ensureMediaRoot, newStorageKey, writeMediaFile, type MediaStorage } from "./media-storage";

export const uploadOperationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function byteFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) return "gif";
  if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}
function completeGif(bytes: Buffer) {
  // GIF decoders tolerate missing trailing blocks. Validate the complete
  // container before decoding so an intact first frame cannot hide truncation.
  if (bytes.length < 13) return false;
  let offset = 13 + ((bytes[10]! & 0x80) ? 3 * (1 << ((bytes[10]! & 7) + 1)) : 0);
  let frames = 0;
  function subBlocks() {
    while (offset < bytes.length) {
      const size = bytes[offset++]!;
      if (size === 0) return true;
      offset += size;
      if (offset > bytes.length) return false;
    }
    return false;
  }
  while (offset < bytes.length) {
    const block = bytes[offset++]!;
    if (block === 0x3b) return frames > 0;
    if (block === 0x21) { offset++; if (!subBlocks()) return false; }
    else if (block === 0x2c) {
      if (offset + 9 > bytes.length) return false;
      const packed = bytes[offset + 8]!;
      offset += 9 + ((packed & 0x80) ? 3 * (1 << ((packed & 7) + 1)) : 0);
      if (offset >= bytes.length) return false;
      offset++; // LZW minimum code size; pixel validity is checked by Sharp.
      if (!subBlocks()) return false;
      frames++;
    } else return false;
  }
  return false;
}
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
  const format = byteFormat(bytes);
  if (!format || `image/${format}` !== mimeType) throw new ApiError(422, "The image bytes do not match an allowed image type.");
  if ((format === "gif" && !completeGif(bytes)) || (format === "webp" && bytes.readUInt32LE(4) + 8 > bytes.length)) throw new ApiError(422, "This image is invalid or incomplete.");
  try {
    const decoder = sharp(bytes, { animated: true, failOn: "warning" });
    const metadata = await decoder.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height) throw new Error("Invalid image.");
    // Stats forces every frame to decode, including trailing GIF/WebP frames,
    // without allocating a full uncompressed image in JavaScript. Keep decoder safety defaults.
    await decoder.stats();
    const frameHeight = metadata.pageHeight || metadata.height;
    const oriented = [5, 6, 7, 8].includes(metadata.orientation || 1);
    const thumbnail = await sharp(bytes, { page: 0, pages: 1, failOn: "warning" }).rotate()
      .resize({ width: 480, height: 360, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return { bytes, thumbnail, filename, mimeType: mimeType!, width: oriented ? frameHeight : metadata.width, height: oriented ? metadata.width : frameHeight,
      sha256: createHash("sha256").update(bytes).digest("hex") };
  } catch { throw new ApiError(422, "This image is invalid or incomplete. Choose a valid PNG, JPEG, WebP, or GIF."); }
}

export async function saveUpload(db: SQL, storage: MediaStorage, request: Request, auth: Session, projectId: string, operationId: string, origin?: string) {
  requirePortalOrigin(request, origin);
  // Commit reservations before the long transaction: nesting a second pool
  // transaction while uploads hold session locks could exhaust the pool.
  const keys = [newStorageKey(), newStorageKey()];
  await db.begin(async reservation => {
    for (const key of keys) await reservation`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`;
  });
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
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
      await assertCurrentSession(tx, auth);
      return { asset: await readAsset(tx, projectId, prior[0].asset_id), duplicate: prior[0].duplicate, status: 200 };
    }
    const duplicate = await tx`SELECT id::text FROM media_assets WHERE project_id=${projectId} AND sha256=${decoded.sha256}`;
    if (duplicate[0]) {
      await tx`INSERT INTO media_upload_operations(actor_id,operation_id,project_id,asset_id,sha256,filename,duplicate)
        VALUES (${auth.user_id},${operationId},${projectId},${duplicate[0].id},${decoded.sha256},${decoded.filename},true)`;
      await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
      await assertCurrentSession(tx, auth);
      return { asset: await readAsset(tx, projectId, duplicate[0].id), duplicate: true, status: 200 };
    }
    const reserved = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
    // Cleanup can win before these row locks. Never write if any reservation was
    // already consumed; retrying the unchanged operation reserves entirely new keys.
    if (reserved.length !== 2) throw new ApiError(503, "Image storage could not be confirmed. Check upload status before retrying.");
    await ensureMediaRoot(storage);
    await assertCurrentSession(tx, auth);
    await writeMediaFile(storage, keys[0]!, decoded.bytes);
    await writeMediaFile(storage, keys[1]!, decoded.thumbnail);
    await assertCurrentSession(tx, auth);
    const assets = await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES (${projectId},${auth.user_id},${decoded.filename},${decoded.filename},${decoded.mimeType},${decoded.width},${decoded.height},${decoded.bytes.byteLength},${decoded.sha256},${keys[0]},${keys[1]}) RETURNING id::text`;
    const assetId = assets[0].id;
    await tx`INSERT INTO media_upload_operations(actor_id,operation_id,project_id,asset_id,sha256,filename,duplicate)
      VALUES (${auth.user_id},${operationId},${projectId},${assetId},${decoded.sha256},${decoded.filename},false)`;
    await projectAudit(tx, auth, project, "media.uploaded", { assetId, filename: decoded.filename, byteSize: decoded.bytes.byteLength });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
    await tx`DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
    return { asset: await readAsset(tx, projectId, assetId), duplicate: false, status: 201 };
  });
}
