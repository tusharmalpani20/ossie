import { publicNoticeFile } from './public-notice-file';

const unavailable = (head: boolean) => new Response(head ? null : 'Data notice unavailable.', {
  status: 404,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
});
/** Exact public build notices only, with no path decoding or portal-shell fallback. */
export async function dataNoticeResponse(request: Request, directory: string) {
  const head = request.method === 'HEAD';
  if (request.method !== 'GET' && !head)
    return new Response('Use GET or HEAD for data notices.', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const url = new URL(request.url);
  const match = /^\/data-licenses\/(UNICODE-LICENSE\.txt|UNICODE-NOTICE\.txt)$/.exec(url.pathname);
  if (!match || url.search) return unavailable(head);
  return await publicNoticeFile(directory, match[1]!, head) ?? unavailable(head);
}
