import type { SQL } from 'bun';
import { ApiError, requirePortalOrigin, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveOperationId } from './document-moves';
import { projectAccess } from './projects';
import { changeDemoLink, readDemoLinkOperation, reviewDemoLinks } from './demo-links';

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
export async function demoLinkRoutes(db: SQL, request: Request, auth: Session | null, origin?: string) {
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
    if (list) return reviewDemoLinks(db, auth, id, origin ?? url.origin, request.signal);
    if (request.method === 'GET') return readDemoLinkOperation(db, auth, id, operationId!, action, request.signal);
    return changeDemoLink(db, auth, id, operationId!, action, await finishBody(request, 16384), request.signal);
  });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

/** Dispatch hint only; each handler establishes fresh authority again before reading or writing. */
export async function linkContentKind(db: SQL, auth: Session, id: string, signal: AbortSignal): Promise<'document' | 'demo'> {
  return authenticatedMutation(db, auth, async tx => {
    if (signal.aborted) throw new ApiError(408, 'The Link request was interrupted.');
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
    const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
    if (!target) throw new ApiError(404, 'This content is unavailable.');
    const project = await projectAccess(tx, auth, target.project_id);
    if (signal.aborted) throw new ApiError(408, 'The Link request was interrupted.');
    const content = (await tx`SELECT kind FROM contents WHERE id=${id} AND project_id=${project.id} AND deleted_at IS NULL FOR UPDATE`)[0];
    if (!content || !['document', 'demo'].includes(content.kind)) throw new ApiError(404, 'This content is unavailable.');
    await assertCurrentSession(tx, auth);
    if (signal.aborted) throw new ApiError(408, 'The Link request was interrupted.');
    return content.kind as 'document' | 'demo';
  });
}
