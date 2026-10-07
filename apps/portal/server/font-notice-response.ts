import { publicNoticeFile } from './public-notice-file';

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
  return await publicNoticeFile(directory, match[1]!, head) ?? unavailable(head);
}
