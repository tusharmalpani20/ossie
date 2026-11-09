import type { SQL } from 'bun';
import { validateProjectAnalyticsQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { readProjectAnalytics } from './project-analytics';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export async function projectAnalyticsRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/projects\/([^/]+)\/analytics$/.exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!);
    if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read Project analytics.');
    const keys = ['from', 'to', 'status', 'page', 'kind', ...(url.searchParams.has('pageSize') ? ['pageSize'] : [])];
    const query = validateProjectAnalyticsQuery({ from: url.searchParams.get('from'), to: url.searchParams.get('to'),
      status: url.searchParams.get('status'), kind: url.searchParams.get('kind'),
      page: /^[1-9]\d*$/.test(url.searchParams.get('page') ?? '') ? Number(url.searchParams.get('page')) : NaN,
      ...(url.searchParams.has('pageSize') ? {pageSize: Number(url.searchParams.get('pageSize'))} : {}) });
    if ([...url.searchParams.keys()].length !== keys.length || !keys.every(key => url.searchParams.getAll(key).length === 1) || !query)
      throw new ApiError(422, 'Choose a valid UTC date range, Link status, content kind and page.');
    if (admitted >= 128) throw new ApiError(503, 'Project analytics could not be loaded. Try again.');
    admitted++; active = true;
    return Response.json(await readProjectAnalytics(db, auth, id, query, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Project analytics could not be loaded. Try again.' },
      { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
