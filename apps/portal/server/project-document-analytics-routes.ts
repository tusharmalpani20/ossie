import type { SQL } from 'bun';
import { validateProjectDocumentAnalyticsQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { readProjectDocumentAnalytics, readDocumentAnalyticsSummary } from './project-document-analytics';
import { readDemoAnalyticsSummary } from './project-analytics';
import { linkContentKind } from './demo-link-routes';
import { assertAnalyticsRequest } from './document-analytics-ingestion';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export function projectDocumentAnalyticsRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  return analyticsRoutes(db, request, auth, 'project');
}
export function documentAnalyticsSummaryRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  return analyticsRoutes(db, request, auth, 'document');
}
async function analyticsRoutes(db: SQL, request: Request, auth: Session | null, scope: 'project' | 'document'): Promise<Response | null> {
  const url = new URL(request.url), route = (scope === 'project'
    ? /^\/api\/projects\/([^/]+)\/document-analytics$/ : /^\/api\/contents\/([^/]+)\/analytics$/).exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!);
    if (request.method !== 'GET') throw new ApiError(405, `Use GET to read ${scope === 'project' ? 'Project' : 'Document'} analytics.`);
    const keys = ['from', 'to', 'status', 'page', ...(url.searchParams.has('pageSize') ? ['pageSize'] : [])];
    const query = validateProjectDocumentAnalyticsQuery({ from: url.searchParams.get('from'), to: url.searchParams.get('to'),
      status: url.searchParams.get('status'), page: /^[1-9]\d*$/.test(url.searchParams.get('page') ?? '') ? Number(url.searchParams.get('page')) : NaN,
      ...(url.searchParams.has('pageSize') ? {pageSize: Number(url.searchParams.get('pageSize'))} : {}) });
    if ([...url.searchParams.keys()].length !== keys.length || !keys.every(key => url.searchParams.getAll(key).length === 1) || !query)
      throw new ApiError(422, 'Choose a valid UTC date range, Link status and page.');
    if (admitted >= 128) throw new ApiError(503, 'Project analytics could not be loaded. Try again.');
    admitted++; active = true;
    let read: typeof readProjectDocumentAnalytics | typeof readDocumentAnalyticsSummary | typeof readDemoAnalyticsSummary
      = readProjectDocumentAnalytics;
    if (scope === 'document') {
      let kind;
      try { kind = await linkContentKind(db, auth, id, request.signal); }
      catch (error) {
        // Kind discovery shares Link authorization, but this route retains its analytics cancellation response.
        assertAnalyticsRequest(request.signal);
        throw error;
      }
      read = kind === 'demo' ? readDemoAnalyticsSummary : readDocumentAnalyticsSummary;
    }
    return Response.json(await read(db, auth, id, query, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Project analytics could not be loaded. Try again.' },
      { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
