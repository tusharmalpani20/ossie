import type { SQL } from 'bun';
import { validateProjectDocumentAnalyticsQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { readProjectDocumentAnalytics } from './project-document-analytics';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export async function projectDocumentAnalyticsRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/projects\/([^/]+)\/document-analytics$/.exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const projectId = requiredDraftId(route[1]!);
    if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read Project analytics.');
    const keys = [...url.searchParams.keys()];
    const query = validateProjectDocumentAnalyticsQuery({ from: url.searchParams.get('from'), to: url.searchParams.get('to'),
      status: url.searchParams.get('status'), page: /^[1-9]\d*$/.test(url.searchParams.get('page') ?? '') ? Number(url.searchParams.get('page')) : NaN });
    if (keys.length !== 4 || !['from', 'to', 'status', 'page'].every(key => url.searchParams.getAll(key).length === 1) || !query)
      throw new ApiError(422, 'Choose a valid UTC date range, Link status and page.');
    if (admitted >= 128) throw new ApiError(503, 'Project analytics could not be loaded. Try again.');
    admitted++; active = true;
    return Response.json(await readProjectDocumentAnalytics(db, auth, projectId, query, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Project analytics could not be loaded. Try again.' },
      { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
