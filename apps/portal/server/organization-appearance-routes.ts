import type { SQL } from 'bun';
import { validateAppearanceProposal } from '@ossie/shared';
import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { readOrganizationAppearance, readAppearanceOperation, saveOrganizationAppearance } from './organization-appearance';

let admitted = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function organizationAppearanceRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url), route = /^\/api\/organizations\/([^/]+)\/(appearance|appearance-operations\/([^/]+))$/.exec(url.pathname);
  if (!route) return null;
  let active = false;
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const organizationId = requiredDraftId(route[1]!);
    if (url.search || route[3] && !uuid.test(route[3])) throw new ApiError(422, 'Choose a valid appearance request.');
    if (!['GET', 'POST'].includes(request.method) || request.method === 'POST' && !route[3]) throw new ApiError(405, 'Use the appearance read or save route.');
    if (admitted >= 128) throw new ApiError(503, 'Appearance is unavailable. Try again.');
    admitted++; active = true;
    if (!route[3]) return Response.json(await readOrganizationAppearance(db, auth, organizationId, request.signal), { headers });
    if (request.method === 'GET') return Response.json({ receipt: await readAppearanceOperation(db, auth, organizationId, route[3], request.signal) }, { headers });
    requirePortalOrigin(request, origin);
    const proposal = validateAppearanceProposal(await finishBody(request, 4096));
    if (!proposal) throw new ApiError(422, 'Choose valid appearance presets, font pairs and saved revision.');
    return Response.json({ receipt: await saveOrganizationAppearance(db, auth, organizationId, route[3], proposal, request.signal) }, { headers });
  } catch (error) {
    const known = error instanceof ApiError;
    return Response.json({ error: known ? error.message : 'Appearance is unavailable. Try again.' }, { status: known ? error.status : 503, headers });
  } finally { if (active) admitted--; }
}
