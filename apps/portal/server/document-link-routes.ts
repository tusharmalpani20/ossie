import { demoLinkRoutes, linkContentKind } from './demo-link-routes';
import type { SQL } from 'bun';
import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveOperationId } from './document-moves';
import { changeDocumentLink, readDocumentLinkOperation, reviewDocumentLinks } from './document-links';

const pending = new Map<string, Promise<void>>();
let admitted = 0;
async function gate<T>(auth: Session, id: string, work: () => Promise<T>) {
  if (admitted >= 128) throw new ApiError(503, 'Link management is busy. Check its outcome before trying again.');
  const key = `${auth.user_id}:${id}`, previous = pending.get(key) ?? Promise.resolve();
  let release!: () => void;
  const tail = new Promise<void>(resolve => { release = resolve; });
  pending.set(key, tail); admitted++;
  try { await previous; return await work(); }
  finally { admitted--; release(); if (pending.get(key) === tail) pending.delete(key); }
}
export async function documentLinkRoutes(db: SQL, request: Request, auth: Session | null, origin?: string) {
  const url = new URL(request.url);
  const route = /^\/api\/contents\/([^/]+)\/(links|link-operations|link-revoke-operations|link-rename-operations)(?:\/([^/]+))?$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  const id = requiredDraftId(route[1]!);
  const list = route[2] === 'links', action = route[2] === 'link-revoke-operations' ? 'revoke' : route[2] === 'link-rename-operations' ? 'rename' : 'create';
  if (url.search || list && route[3] || !list && !route[3]) throw new ApiError(422, 'Use the exact Link endpoint.');
  if (request.method !== 'GET' && !(request.method === 'POST' && !list)) throw new ApiError(405, 'Use GET to read Links or POST to create, rename or revoke.');
  const operationId = list ? null : moveOperationId(route[3]);
  if (request.method === 'POST') requirePortalOrigin(request, origin);
  const result = await gate(auth, id, async () => {
    if (await linkContentKind(db, auth, id, request.signal) === 'demo') {
      const response = await demoLinkRoutes(db, request, auth, origin);
      if (!response) throw new ApiError(500, 'The Link route could not be resolved.');
      return response;
    }
    if (list) return reviewDocumentLinks(db, auth, id, origin ?? url.origin, request.signal);
    if (request.method === 'GET') return readDocumentLinkOperation(db, auth, id, operationId!, action, request.signal);
    return changeDocumentLink(db, auth, id, operationId!, action, await finishBody(request, 16384), request.signal);
  });
  if (result instanceof Response) return result;
  return Response.json(result, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
