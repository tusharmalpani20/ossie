import type { SQL } from 'bun';
import { validateDocumentLinkAnalyticsEvent, validateDocumentLinkAnalyticsDateRange } from '@ossie/shared';
import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { ingestDocumentAnalytics } from './document-analytics-ingestion';
import { readDocumentLinkAnalytics } from './document-analytics-aggregate';
import { readDemoLinkAnalytics } from './demo-analytics-aggregate';
import { linkContentKind } from './demo-link-routes';

let publicAdmitted = 0, privateAdmitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
function excluded(request: Request) {
  const agent = request.headers.get('user-agent') ?? '';
  const purpose = `${request.headers.get('purpose') ?? ''};${request.headers.get('sec-purpose') ?? ''}`;
  return /googlebot|bingbot|duckduckbot|baiduspider|yandexbot|applebot|twitterbot|facebookexternalhit|linkedinbot|slurp|crawler|spider|slackbot|discordbot|telegrambot/i.test(agent)
    || /(?:^|[;,\s])(?:prefetch|prerender)(?:$|[;,\s])/i.test(purpose);
}
export async function publicDocumentAnalyticsRoutes(db: SQL, request: Request, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/public\/documents\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/analytics$/.exec(url.pathname);
  if (!route) return null;
  let admitted = false;
  try {
    if (route.slice(1).some(slug => !slug || slug.length < 2 || slug.length > 63) || url.search) throw new ApiError(422, 'This viewing event is invalid.');
    if (request.method !== 'POST') throw new ApiError(405, 'Use POST to send a viewing event.');
    requirePortalOrigin(request, origin);
    if (request.headers.get('sec-fetch-site') !== 'same-origin' || !['cors', 'same-origin'].includes(request.headers.get('sec-fetch-mode') ?? '')
      || request.headers.get('sec-fetch-dest') !== 'empty') throw new ApiError(403, 'Send viewing events from this Ossie reader.');
    if (publicAdmitted >= 128) throw new ApiError(503, 'Viewing events could not be saved. Try again.');
    publicAdmitted++; admitted = true;
    const event = validateDocumentLinkAnalyticsEvent(await finishBody(request, 2048));
    if (!event) throw new ApiError(422, 'This viewing event is invalid.');
    await ingestDocumentAnalytics(db, { organizationSlug: route[1]!, projectSlug: route[2]!, linkSlug: route[3]! }, event, excluded(request), request.signal);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 503;
    const message = [404, 409, 410].includes(status) ? 'This viewing sequence is unavailable.'
      : status === 503 ? 'Viewing events could not be saved. Try again.' : status === 403 ? 'Send viewing events from this Ossie reader.' : 'This viewing event is invalid.';
    return Response.json({ error: message }, { status, headers });
  } finally { if (admitted) publicAdmitted--; }
}
export async function documentLinkAnalyticsRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/contents\/([^/]+)\/links\/([^/]+)\/analytics$/.exec(url.pathname);
  if (!route) return null;
  let admitted = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!), linkId = requiredDraftId(route[2]!);
    if (request.method !== 'GET') throw new ApiError(405, 'Use GET to read Link analytics.');
    const range = validateDocumentLinkAnalyticsDateRange({ from: url.searchParams.get('from'), to: url.searchParams.get('to') });
    if ([...url.searchParams.keys()].length !== 2 || url.searchParams.getAll('from').length !== 1 || url.searchParams.getAll('to').length !== 1 || !range)
      throw new ApiError(422, 'Choose a valid UTC date range of at most 366 days.');
    if (privateAdmitted >= 128) throw new ApiError(503, 'Analytics could not be loaded. Try again.');
    privateAdmitted++; admitted = true;
    const read = await linkContentKind(db, auth, id, request.signal) === 'demo' ? readDemoLinkAnalytics : readDocumentLinkAnalytics;
    return Response.json(await read(db, auth, id, linkId, range, request.signal), { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Analytics could not be loaded. Try again.' }, { status: known ? error.status : 503, headers });
  } finally { if (admitted) privateAdmitted--; }
}
