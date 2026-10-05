import { validateCaptureDestinationCollection, type CaptureDestinationCollectionQuery } from '@ossie/shared';
import type { Session } from './core';
import { ApiError } from './core';
import { requiredDraftId } from './content-validation';

export type CaptureDestinationReader = (request: Request, auth: Session) => Promise<Response | null>;
const unavailable = () => new ApiError(503, 'Available capture destinations could not be checked. Try again.');
function notAborted(request: Request) {
  if (request.signal.aborted) throw new ApiError(408, 'The capture destination check was interrupted.');
}
/** Fixed GET delegation only; the supplied reader owns fresh active-Project/session authorization. */
export async function captureDestinationCollectionRoutes(request: Request, auth: Session | null, read: CaptureDestinationReader): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/capture-destinations$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(404, 'This extension endpoint is unavailable.');
  const projectId = requiredDraftId(match[1]!);
  const keys = ['kind','q','sort','page','pageSize'], params = url.searchParams;
  const kind = params.get('kind'), q = (params.get('q') ?? '').trim(), sort = params.get('sort') ?? 'newest';
  const page = params.get('page') ?? '1', pageSize = params.get('pageSize') ?? '25';
  if ([...params.keys()].some(key => !keys.includes(key) || params.getAll(key).length !== 1)
    || (kind !== 'document' && kind !== 'demo') || q.length > 2000 || q.includes('\0') || !['newest','name'].includes(sort)
    || !/^[1-9][0-9]*$/.test(page) || Number(page) > 1000000 || !/^(25|50|100)$/.test(pageSize))
    throw new ApiError(422, 'Choose valid capture destination search and pagination.');
  const query: CaptureDestinationCollectionQuery = { projectId, kind, q, page: Number(page), pageSize: Number(pageSize) as 25 | 50 | 100 };
  // Construct the sole internal route ourselves. No credentials, caller URL or write method is forwarded.
  const target = new URL(url.origin); target.pathname = `/api/projects/${projectId}/contents`;
  target.search = new URLSearchParams({ kind, q, sort, page, pageSize }).toString();
  notAborted(request);
  const response = await read(new Request(target, { method: 'GET', signal: request.signal }), auth);
  notAborted(request);
  if (!response || response.status !== 200) throw unavailable();
  let data: Record<string, unknown>;
  try { data = await response.json(); } catch { throw unavailable(); }
  notAborted(request);
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw unavailable();
  // Titles and authoring fences suffice for selection. Draft bytes, prose and people stay in the portal.
  const items = data.items.map(value => {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    return { id: row.id, projectId: row.projectId, kind: row.kind, title: row.title, generation: row.generation, revision: row.revision };
  });
  const result = validateCaptureDestinationCollection({ items, total: data.total, totalAll: data.totalAll, page: data.page, pageSize: data.pageSize }, query);
  if (!result) throw unavailable();
  return Response.json(result, { headers: { 'Cache-Control': 'no-store, private' } });
}
