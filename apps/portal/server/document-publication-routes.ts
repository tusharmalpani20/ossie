import type { SQL } from 'bun';
import { ApiError, requirePortalOrigin, type Session } from './core';
import type { MediaStorage } from './media-storage';
import { finishBody, requiredDraftId } from './content-validation';
import { moveOperationId } from './document-moves';
import { createDocumentPublication, documentPublicationProposal, readDocumentPublication,
  readDocumentPublicationOperation, reviewDocumentPublication } from './document-publications';

// Admission bounds streamed proposals and exact checks without requiring a room.
const pending = new Map<string, Promise<void>>();
let admitted = 0;
async function requestGate<T>(auth: Session, id: string, work: () => Promise<T>) {
  if (admitted >= 128) throw new ApiError(503, 'Publishing is busy. Check its outcome before trying again.');
  const key = `${auth.user_id}:${id}`, previous = pending.get(key) ?? Promise.resolve();
  let release!: () => void;
  const tail = new Promise<void>(resolve => { release = resolve; });
  pending.set(key, tail);
  admitted++;
  try { await previous; return await work(); }
  finally { admitted--; release(); if (pending.get(key) === tail) pending.delete(key); }
}
export async function documentPublicationRoutes(
  db: SQL, storage: MediaStorage, request: Request, auth: Session | null, origin?: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const review = /^\/api\/contents\/([^/]+)\/publication-review$/.exec(url.pathname);
  const operation = /^\/api\/contents\/([^/]+)\/publication-operations\/([^/]+)$/.exec(url.pathname);
  const detail = /^\/api\/contents\/([^/]+)\/publications\/([^/]+)$/.exec(url.pathname);
  if (!review && !operation && !detail) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  const id = requiredDraftId((review ?? operation ?? detail)![1]!);
  if (url.search) throw new ApiError(422, 'Use the exact Publication endpoint without query fields.');
  if (request.method !== 'GET' && !(operation && request.method === 'POST'))
    throw new ApiError(405, 'Use GET to review or read Publications, or POST to publish.');
  const operationId = operation ? moveOperationId(operation[2]) : null;
  const publicationId = detail ? requiredDraftId(detail[2]!) : null;
  if (request.method === 'POST') requirePortalOrigin(request, origin);
  const result = await requestGate(auth, id, async () => {
    if (review) return reviewDocumentPublication(db, storage, auth, id);
    if (detail) return readDocumentPublication(db, auth, id, publicationId!);
    if (request.method === 'GET') return readDocumentPublicationOperation(db, auth, id, operationId!);
    const proposal = documentPublicationProposal(id, await finishBody(request, 16384));
    return createDocumentPublication(db, storage, auth, id, operationId!, proposal);
  });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
