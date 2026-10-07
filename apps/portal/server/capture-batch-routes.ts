import { ApiError, requirePortalOrigin, type Session } from './core';
import { contentOperation, finishBody, requiredDraftId } from './content-validation';
import { moveGeneration } from './document-moves';
import { captureBatchProposal } from './capture-batch-operations';
import type { createCollaboration } from './collaboration';

export type CaptureBatchService = Pick<Awaited<ReturnType<typeof createCollaboration>>,
  'moveRequest' | 'readCaptureBatchSource' | 'readCaptureBatchOperation' | 'changeCaptureBatchOperation'>;

/** Portal-only admission; the room service establishes fresh actor and Draft authority. */
export async function captureBatchRoutes(request: Request, auth: Session | null,
  service?: Partial<CaptureBatchService> | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^\/api\/contents\/([^/]+)\/(capture-batches|capture-batch-operations)\/([^/]+)$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  const id = requiredDraftId(match[1]!), operationId = contentOperation(match[3]);
  const source = match[2] === 'capture-batches';
  if (request.method !== 'GET' && (source || request.method !== 'POST'))
    throw new ApiError(405, source ? 'Use GET to confirm a capture batch.' : 'Use GET or POST for a capture batch action.');
  if (request.method === 'POST') requirePortalOrigin(request, origin);
  if (!service?.moveRequest || (source ? !service.readCaptureBatchSource
    : request.method === 'GET' ? !service.readCaptureBatchOperation : !service.changeCaptureBatchOperation))
    throw new ApiError(503, 'Capture batch editing is temporarily unavailable.');
  // Reserve admission before consuming a streamed command: its exact Check must
  // not report absence while an earlier body can still become a committed action.
  const result = await service.moveRequest(auth, id, async () => {
    if (request.method === 'GET') {
      const raw = url.searchParams.get('generation');
      if ([...url.searchParams.keys()].some(key => key !== 'generation')
        || url.searchParams.getAll('generation').length !== 1 || !raw || !/^[1-9][0-9]*$/.test(raw))
        throw new ApiError(422, 'Choose the exact Draft generation.');
      const generation = moveGeneration(Number(raw));
      return source ? service.readCaptureBatchSource!(auth, id, generation, operationId)
        : service.readCaptureBatchOperation!(auth, id, generation, operationId);
    }
    if (url.search) throw new ApiError(422, 'Submit the capture batch action in JSON.');
    return service.changeCaptureBatchOperation!(auth, id, operationId,
      captureBatchProposal(id, await finishBody(request, 16384)));
  });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store, private' } });
}
