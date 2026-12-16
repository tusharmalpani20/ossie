import { canManageProjectContent } from "@ossie/shared";
import type { SQL } from "bun";
import { ApiError, assertCurrentSession, authenticatedMutation, jsonBody, requiredId, value, type Session } from "./core";
import { projectAccess, projectAudit } from "./projects";
import { enqueueAssetFiles, mediaSelect, readAsset, tombstoneUploadOperations, tombstoneStepScreenshotCaptureOperations } from "./media-assets";
import { readMediaFile, type MediaStorage } from "./media-storage";
import { saveUpload, uploadOperationPattern } from "./media-upload";
import { detachCaptureAssets } from "./capture-maintenance";
import { projectMediaRedactionRoutes } from "./project-media-redaction";

function disposition(filename: string, download: boolean) {
  const name = (filename.split(/[\\/]/).at(-1) || "image").replace(/[\x00-\x1f\x7f]/g, "");
  const ascii = name.replace(/[^\x20-\x7e]|["\\;]/g, "_");
  const encoded = encodeURIComponent(name).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16)}`);
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
export async function projectMediaRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const redaction = await projectMediaRedactionRoutes(db, storage, request, auth, origin);
  if (redaction) return redaction;
  const route = /^\/api\/projects\/([^/]+)\/media(?:\/(?:uploads\/([^/]+)|([^/]+)(?:\/(original|thumbnail|metadata|delete))?))?$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const projectId = requiredId(route[1]!);
  const operationId = route[2];
  const assetId = route[3] ? requiredId(route[3]) : null;
  const action = route[4];
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (operationId) {
    if (!uploadOperationPattern.test(operationId)) throw new ApiError(404, "This upload operation is unavailable.");
    if (request.method === "GET") {
      return respond(await authenticatedMutation(db, auth, async tx => {
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:media:${operationId}`},0))`;
        await assertCurrentSession(tx, auth);
        await projectAccess(tx, auth, projectId);
        const rows = await tx`SELECT project_id::text,asset_id::text,duplicate FROM media_upload_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
        if (rows[0] && !rows[0].asset_id) throw new ApiError(410, "This upload operation is no longer available. Start a new operation.");
        if (!rows[0] || rows[0].project_id !== projectId) return { asset: null };
        return { asset: await readAsset(tx, projectId, rows[0].asset_id), duplicate: rows[0].duplicate };
      }));
    }
    if (request.method === "POST") {
      const { status, ...result } = await saveUpload(db, storage, request, auth, projectId, operationId, origin);
      return respond(result, status);
    }
    throw new ApiError(404, "This endpoint is unavailable.");
  }
  if (request.method === "GET" && !assetId) {
    const mime = url.searchParams.get("mime");
    if (mime !== null && mime !== "image/gif") throw new ApiError(422, "Choose a valid media scope.");
    const q = (url.searchParams.get("q") || "").trim();
    const filter = url.searchParams.get("filter") || "all";
    const sort = url.searchParams.get("sort") || "newest";
    const page = Number(url.searchParams.get("page") || 1);
    const pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (!["all", "screenshots", "images", "unused"].includes(filter) || !["newest", "name"].includes(sort) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid media filters and pagination.");
    return respond(await authenticatedMutation(db, auth, async tx => {
      await projectAccess(tx, auth, projectId);
      const all = await tx`SELECT count(*)::int AS count FROM media_assets WHERE project_id=${projectId} AND (${mime}::text IS NULL OR mime_type=${mime})`;
      const criteria = filter === "screenshots" ? "a.has_capture" : filter === "unused" ? "NOT EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=a.id)" : "TRUE";
      const where = ` AND ${mime ? "a.mime_type='image/gif' AND " : ""}${criteria} AND (position(lower($2) in lower(a.filename))>0 OR position(lower($2) in lower(a.title))>0)`;
      const counts = await tx.unsafe(`SELECT count(*)::int AS count FROM (${mediaSelect}${where}) assets`, [projectId, q]);
      const total = counts[0].count;
      const effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
      const items = await tx.unsafe(`${mediaSelect}${where} ORDER BY ${sort === "name" ? "lower(a.title),a.id" : "a.created_at DESC,a.id DESC"} LIMIT $3 OFFSET $4`, [projectId, q, pageSize, (effectivePage - 1) * pageSize]);
      await assertCurrentSession(tx, auth);
      return { items, total, totalAll: all[0].count, page: effectivePage, pageSize, maxFileBytes: storage.maxFileBytes };
    }));
  }
  if (request.method === "GET" && assetId && (!action || ["original", "thumbnail"].includes(action))) {
    return await authenticatedMutation(db, auth, async tx => {
      const project = await projectAccess(tx, auth, projectId);
      const asset = await readAsset(tx, projectId, assetId);
      if (!action) return respond({ asset, canDelete: canManageProjectContent(project.role) && asset.usageCount === 0 });
      const keys = await tx`SELECT original_key,thumbnail_key FROM media_assets WHERE project_id=${projectId} AND id=${assetId}`;
      // Resolve bytes under Project authorization locks; lazy file responses can
      // otherwise race asset deletion/cleanup after authorization has returned.
      const bytes = await readMediaFile(storage, action === "original" ? keys[0].original_key : keys[0].thumbnail_key);
      if (action === "original" && bytes.byteLength !== asset.byteSize) throw new ApiError(503, "This image is temporarily unavailable.");
      await assertCurrentSession(tx, auth);
      return new Response(bytes, { headers: { "Content-Type": action === "original" ? asset.mimeType : "image/webp", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Referrer-Policy": "no-referrer",
        "Content-Disposition": disposition(action === "original" ? asset.filename : "preview.webp", action === "original" && url.searchParams.get("download") === "1") } });
    });
  }
  if (request.method !== "POST" || !assetId || !["metadata", "delete"].includes(action || "")) throw new ApiError(404, "This endpoint is unavailable.");
  const body = await jsonBody(request, origin);
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) throw new ApiError(422, "Review this Media Asset before saving.", { revision: "A current revision is required." });
  const title = value(body, "title").trim();
  const altText = value(body, "altText");
  if (action === "metadata") {
    const fields: Record<string, string> = {};
    if (!title || title.length > 255) fields.title = "Enter a title of 1–255 characters.";
    if (typeof body.altText !== "string") fields.altText = "Enter alt text.";
    if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
  }
  return respond(await authenticatedMutation(db, auth, async tx => {
    const project = await projectAccess(tx, auth, projectId, action === "delete");
    await tx`SELECT id FROM media_assets WHERE project_id=${projectId} AND id=${assetId} FOR UPDATE`;
    await assertCurrentSession(tx, auth);
    const before = await readAsset(tx, projectId, assetId);
    if (before.revision !== body.revision) throw new ApiError(409, "This Media Asset changed. Review the current metadata before continuing.", undefined, { asset: before });
    if (action === "delete") {
      if (before.usageCount > 0) throw new ApiError(409, "This Media Asset is protected by a resumable capture, Draft, history, or Publication reference.", undefined, { asset: before });
      await enqueueAssetFiles(tx, projectId, assetId);
      await detachCaptureAssets(tx, projectId, assetId);
      await tombstoneUploadOperations(tx, projectId, assetId);
      await tombstoneStepScreenshotCaptureOperations(tx, projectId, assetId);
      await tx`DELETE FROM media_assets WHERE project_id=${projectId} AND id=${assetId}`;
      await projectAudit(tx, auth, project, "media.deleted", { assetId, filename: before.filename });
      await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
      return { deleted: true };
    }
    await tx`UPDATE media_assets SET title=${title},alt_text=${altText},revision=revision+1 WHERE project_id=${projectId} AND id=${assetId}`;
    await projectAudit(tx, auth, project, "media.metadata.updated", { assetId, before: { title: before.title, altText: before.altText }, after: { title, altText } });
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
    return { asset: await readAsset(tx, projectId, assetId) };
  }));
}
