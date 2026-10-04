import type { SQL } from 'bun';
import { parseProjectSharedLinksQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { readProjectSharedLinks } from './project-shared-links';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export async function projectSharedLinkRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/projects\/([^/]+)\/shared-links$/.exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!);
    if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read Shared Links.');
    const query = parseProjectSharedLinksQuery(url.searchParams);
    if (!query) throw new ApiError(422, 'Choose a valid search, content kind, status, sort, page and page size.');
    if (admitted >= 128) throw new ApiError(503, 'Shared Links could not be loaded. Try again.');
    admitted++; active = true;
    return Response.json(await readProjectSharedLinks(db, auth, id, query, origin ?? url.origin, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Shared Links could not be loaded. Try again.' },
      { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
