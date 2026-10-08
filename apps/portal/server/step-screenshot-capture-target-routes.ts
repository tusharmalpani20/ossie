import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { moveGeneration } from './document-moves';
import { captureReadNotAborted } from './capture-destination-source';
import type { createCollaboration } from './collaboration';
export type StepScreenshotCaptureTargetService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'prepareStepScreenshotCapture'>;
/** Cookie/room-only preparation. An inert target never authorizes extension pixels or media. */
export async function stepScreenshotCaptureTargetRoutes(request: Request, auth: Session | null, service?: Partial<StepScreenshotCaptureTargetService> | null) {
  const url = new URL(request.url), path = /^\/api\/contents\/([^/]+)\/steps\/([^/]+)\/screenshot-capture-target$/.exec(url.pathname);
  if (!path) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(405, 'Use GET to check the original empty Step.');
  if ([...url.searchParams.keys()].some(key => !['generation', 'projectId'].includes(key))
    || ['generation', 'projectId'].some(key => url.searchParams.getAll(key).length !== 1))
    throw new ApiError(422, 'Check the exact original Step scope.');
  const rawGeneration = url.searchParams.get('generation')!;
  if (!/^[1-9][0-9]{0,9}$/.test(rawGeneration)) throw new ApiError(422, 'Choose the Draft generation.');
  const generation = moveGeneration(Number(rawGeneration)), contentId = requiredDraftId(path[1]!), stepId = requiredDraftId(path[2]!);
  const projectId = requiredDraftId(url.searchParams.get('projectId')!);
  captureReadNotAborted(request.signal);
  if (!service?.moveRequest || !service.prepareStepScreenshotCapture) throw new ApiError(503, 'Screenshot target preparation is temporarily unavailable.');
  const prepare = service.prepareStepScreenshotCapture;
  const target = await service.moveRequest(auth, contentId, () => {
    captureReadNotAborted(request.signal);
    return prepare(auth, projectId, contentId, generation, stepId, request.signal);
  });
  captureReadNotAborted(request.signal);
  return Response.json({ target }, { headers: { 'Cache-Control': 'no-store' } });
}
