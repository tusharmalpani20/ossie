import type { SQL } from "bun";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { captureAccess, requireLiveCapture, unavailableCapture } from "./capture-store";
import { readMediaFile, type MediaStorage } from "./media-storage";

export const CAPTURE_PREVIEW_MAX_BYTES = 512 * 1024;
const idPattern = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Only an initiating actor's current capture action can authorize these bytes. */
export async function capturePreviewRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session, instanceId: string, origin: string): Promise<Response | null> {
  const route = /^\/api\/extension\/capture-sessions\/([^/]+)\/actions\/([^/]+)\/thumbnail$/.exec(new URL(request.url).pathname);
  if (!route) return null;
  const sessionId = route[1]!, actionId = route[2]!;
  if (request.method !== "GET" || !idPattern.test(sessionId) || !idPattern.test(actionId)) throw unavailableCapture();
  return await authenticatedMutation(db, auth, async tx => {
    const { project } = await captureAccess(tx, auth, sessionId, instanceId, origin);
    await requireLiveCapture(tx, sessionId);
    const rows = await tx`SELECT m.thumbnail_key,m.width,m.height FROM capture_actions a JOIN media_assets m ON m.id=a.asset_id AND m.project_id=a.project_id
      WHERE a.id=${actionId} AND a.session_id=${sessionId} AND a.project_id=${project.id}`;
    if (!rows[0]) throw unavailableCapture();
    let bytes: Awaited<ReturnType<typeof readMediaFile>>;
    try {
      if (![rows[0].width, rows[0].height].every(value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 32768)) throw new Error();
      // Read under tenant/capture locks rather than returning a lazy file that
      // deletion or cleanup could unlink after authorization has completed.
      bytes = await readMediaFile(storage, rows[0].thumbnail_key, CAPTURE_PREVIEW_MAX_BYTES);
      if (bytes.byteLength < 12 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") throw new Error();
    } catch { throw new ApiError(503, "This capture preview is temporarily unavailable. Try again."); }
    await assertCurrentSession(tx, auth);
    await requireLiveCapture(tx, sessionId);
    return new Response(bytes, { headers: {
      "Content-Type": "image/webp", "Content-Length": String(bytes.byteLength), "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer", "Content-Disposition": 'inline; filename="preview.webp"',
      "X-Ossie-Source-Width": String(rows[0].width), "X-Ossie-Source-Height": String(rows[0].height),
    } });
  });
}
