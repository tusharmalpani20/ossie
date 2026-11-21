import { extensionArchiveName } from "../extension-archive";
import { ApiError, type Session } from "./core";

export async function extensionDownload(request: Request, auth: Session | null): Promise<Response> {
  if (!auth) throw new ApiError(401, "Sign in to download Ossie Capture.");
  if (request.method !== "GET") throw new ApiError(405, "Use GET to download Ossie Capture.");
  const archive = Bun.file(new URL(`../dist/downloads/${extensionArchiveName}`, import.meta.url));
  if (!await archive.exists()) throw new ApiError(503, "The extension download is temporarily unavailable.");
  return new Response(archive, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${extensionArchiveName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
