import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";

const maxNoticeBytes = 128 * 1024;
const unavailable = (head: boolean) => new Response(head ? null : "Font notice unavailable.", {
  status: 404,
  headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
});

/** Public build artifacts only; this route never falls through to portal HTML. */
export async function fontNoticeResponse(request: Request, directory: string) {
  const head = request.method === "HEAD";
  if (request.method !== "GET" && !head)
    return new Response("Use GET or HEAD for font notices.", { status: 405, headers: { Allow: "GET, HEAD" } });
  const url = new URL(request.url);
  // Match the build hook's output grammar literally, without decoding path input.
  // A bounded package filename also permits newly installed Fontsource families.
  const match = /^\/font-licenses\/(NOTICE\.txt|fontsource-(?:variable-)?[a-z0-9-]{1,80}\.txt)$/.exec(url.pathname);
  if (!match || url.search) return unavailable(head);
  try {
    const root = await lstat(directory);
    if (!root.isDirectory() || root.isSymbolicLink()) return unavailable(head);
    const path = join(directory, match[1]!);
    const candidate = await lstat(path);
    if (!candidate.isFile() || candidate.isSymbolicLink()) return unavailable(head);
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > maxNoticeBytes) return unavailable(head);
      // Bound allocation and detect replacement/growth during the read.
      const bytes = Buffer.alloc(stat.size + 1);
      let size = 0;
      while (size < bytes.length) {
        const result = await file.read(bytes, size, bytes.length - size, null);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      if (size !== stat.size) return unavailable(head);
      return new Response(head ? null : bytes.subarray(0, size), { headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": String(size),
        "X-Content-Type-Options": "nosniff",
      } });
    } finally { await file.close(); }
  } catch {
    // Missing/unreadable build files expose no installation path or exception.
    return unavailable(head);
  }
}
