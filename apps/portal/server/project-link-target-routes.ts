import type { SQL } from 'bun';
import { parseProjectLinkTargetsQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { readProjectLinkTargets } from './project-link-targets';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export async function projectLinkTargetRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/projects\/([^/]+)\/link-targets$/.exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!);
    if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read published targets.');
    const query = parseProjectLinkTargetsQuery(url.searchParams);
    if (!query) throw new ApiError(422, 'Choose a valid content kind, search and page.');
    if (admitted >= 128) throw new ApiError(503, 'Published targets could not be loaded. Try again.');
    admitted++; active = true;
    return Response.json(await readProjectLinkTargets(db, auth, id, query, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Published targets could not be loaded. Try again.' },
      { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
