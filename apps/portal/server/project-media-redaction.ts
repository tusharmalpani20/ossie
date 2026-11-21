import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { validateDocumentCrop, type DocumentCrop } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, jsonBody, requirePortalOrigin, requiredId, type Session } from "./core";
import { readAsset } from "./media-assets";
import { renderRedaction } from "./media-redaction";
import { ensureMediaRoot, readMediaFile, writeMediaFile, type MediaStorage } from "./media-storage";
import { releaseMediaUploadFiles, reserveMediaUploadFiles, uploadOperationPattern } from "./media-upload";
import { projectAccess, projectAudit, readProject } from "./projects";

const writes = new Map<string, Promise<unknown>>();

async function lockOperation(tx: TransactionSQL, auth: Session, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:media-redaction:${operationId}`},0))`;
  await assertCurrentSession(tx, auth);
}

async function previousCopy(tx: TransactionSQL, auth: Session, projectId: string, sourceId: string, operationId: string, digest?: string) {
  const [previous] = await tx`SELECT project_id::text, source_asset_id::text, asset_id::text, proposal_digest
    FROM media_redaction_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
  if (!previous) return null;
  if (previous.project_id !== projectId || previous.source_asset_id !== sourceId ||
    (digest !== undefined && previous.proposal_digest !== digest)) {
    throw new ApiError(409, "This save belongs to a different redaction.");
  }
  if (!previous.asset_id) throw new ApiError(410, "The redacted copy was removed from Media Library.");
  const asset = await readAsset(tx, projectId, previous.asset_id);
  if (asset.sourceAssetId !== sourceId) throw new ApiError(410, "The original image is unavailable.");
  return asset;
}

export async function projectMediaRedactionRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null, origin?: string) {
  const url = new URL(request.url);
  const route = /^\/api\/projects\/([^/]+)\/media\/([^/]+)\/redact\/([^/]+)$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const projectId = requiredId(route[1]!), sourceId = requiredId(route[2]!);
  const operationId = route[3]!.toLowerCase();
  if (!uploadOperationPattern.test(operationId)) throw new ApiError(404, "This redaction is unavailable.");
  const operationKey = `${auth.user_id}:${operationId}`;
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (url.search) throw new ApiError(422, "Check the redaction before saving.");
  if (request.method === "GET") {
    // Cover the interval before the write takes its database lock, including
    // reservation of the files needed to make rollback safe.
    await writes.get(operationKey);
    return respond(await authenticatedMutation(db, auth, async tx => {
      await lockOperation(tx, auth, operationId);
      await projectAccess(tx, auth, projectId);
      await readAsset(tx, projectId, sourceId);
      return { operationId, asset: await previousCopy(tx, auth, projectId, sourceId, operationId) };
    }));
  }
  if (request.method !== "POST") throw new ApiError(405, "This action is unavailable.");
  requirePortalOrigin(request, origin);
  const save = (writes.get(operationKey) ?? Promise.resolve()).then(() =>
    saveMediaRedaction(db, storage, request, auth, projectId, sourceId, operationId, origin));
  const settled = save.catch(() => {});
  writes.set(operationKey, settled);
  try {
    const { status, asset } = await save;
    return respond({ operationId, asset }, status);
  } finally {
    if (writes.get(operationKey) === settled) writes.delete(operationKey);
  }
}

async function saveMediaRedaction(db: SQL, storage: MediaStorage, request: Request, auth: Session,
  projectId: string, sourceId: string, operationId: string, origin?: string) {
  const keys = await reserveMediaUploadFiles(db);
  return await authenticatedMutation(db, auth, async tx => {
    await lockOperation(tx, auth, operationId);
    await readProject(tx, auth, projectId);
    const body = await jsonBody(request, origin, 2048);
    if (Object.keys(body).length !== 1) throw new ApiError(422, "Check the redaction before saving.");
    let region: DocumentCrop;
    try { region = validateDocumentCrop(body.region); }
    catch { throw new ApiError(422, "Draw an area to cover on the screenshot."); }
    const digest = createHash("sha256").update(JSON.stringify(region)).digest("hex");
    const [source] = await tx`SELECT original_key, sha256, byte_size::float8 AS size, title FROM media_assets
      WHERE project_id=${projectId} AND id=${sourceId}`;
    if (!source) throw new ApiError(404, "The original image is unavailable.");
    const existing = await previousCopy(tx, auth, projectId, sourceId, operationId, digest);
    if (existing) {
      await projectAccess(tx, auth, projectId);
      await readAsset(tx, projectId, sourceId);
      await releaseMediaUploadFiles(tx, keys);
      return { asset: await readAsset(tx, projectId, existing.id), status: 200 };
    }
    const bytes = await readMediaFile(storage, source.original_key, storage.maxFileBytes);
    if (bytes.byteLength !== source.size || createHash("sha256").update(bytes).digest("hex") !== source.sha256)
      throw new ApiError(503, "The original image is temporarily unavailable.");
    const rendered = await renderRedaction(Buffer.from(bytes), region, storage.maxFileBytes);
    const project = await projectAccess(tx, auth, projectId);
    await readAsset(tx, projectId, sourceId);
    const reserved = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
    if (reserved.length !== keys.length) throw new ApiError(503, "Check whether the redacted copy was saved before trying again.");
    const title = `${String(source.title).slice(0, 230)} (redacted)`;
    const filename = rendered.mimeType === "image/webp" ? "redacted-image.webp" : "redacted-image.png";
    await ensureMediaRoot(storage);
    await assertCurrentSession(tx, auth);
    await writeMediaFile(storage, keys[0], rendered.bytes);
    await writeMediaFile(storage, keys[1], rendered.thumbnail);
    await assertCurrentSession(tx, auth);
    const [saved] = await tx`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,
      original_key,thumbnail_key,source_type,source_asset_id)
      VALUES (${projectId},${auth.user_id},${filename},${title},${rendered.mimeType},${rendered.width},${rendered.height},${rendered.bytes.byteLength},
        ${rendered.sha256},${keys[0]},${keys[1]},'derivative',${sourceId}) RETURNING id::text`;
    await tx`INSERT INTO media_redaction_operations(actor_id,operation_id,project_id,source_asset_id,asset_id,proposal_digest)
      VALUES (${auth.user_id},${operationId},${projectId},${sourceId},${saved.id},${digest})`;
    await projectAudit(tx, auth, project, "media.redacted", { assetId: saved.id, sourceAssetId: sourceId });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
    await releaseMediaUploadFiles(tx, keys);
    return { asset: await readAsset(tx, projectId, saved.id), status: 201 };
  });
}
