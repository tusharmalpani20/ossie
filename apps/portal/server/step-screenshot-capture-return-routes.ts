import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { moveGeneration } from './document-moves';
import { captureReadNotAborted } from './capture-destination-source';
import type { createCollaboration } from './collaboration';
export type StepScreenshotCaptureReturnService = Pick<Awaited<ReturnType<typeof createCollaboration>>, 'moveRequest' | 'prepareStepScreenshotCaptureAttachment'>;
/** Receipt identifiers select an independently authorized fresh attachment review. */
export async function stepScreenshotCaptureReturnRoutes(request: Request, auth: Session | null,
  service?: Partial<StepScreenshotCaptureReturnService> | null) {
  const url = new URL(request.url), path = /^\/api\/contents\/([^/]+)\/steps\/([^/]+)\/screenshot-capture-attachment$/.exec(url.pathname);
  if (!path) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(405, 'Use GET to review the original screenshot attachment.');
  const keys = ['generation', 'projectId', 'captureOperationId'];
  if ([...url.searchParams.keys()].some(key => !keys.includes(key)) || keys.some(key => url.searchParams.getAll(key).length !== 1))
    throw new ApiError(422, 'Check the exact original screenshot scope.');
  const rawGeneration = url.searchParams.get('generation')!, captureOperationId = url.searchParams.get('captureOperationId')!;
  if (!/^[1-9][0-9]{0,9}$/.test(rawGeneration) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(captureOperationId))
    throw new ApiError(422, 'Review the original screenshot operation and Draft generation.');
  const generation = moveGeneration(Number(rawGeneration)), contentId = requiredDraftId(path[1]!), stepId = requiredDraftId(path[2]!);
  const projectId = requiredDraftId(url.searchParams.get('projectId')!);
  captureReadNotAborted(request.signal);
  if (!service?.moveRequest || !service.prepareStepScreenshotCaptureAttachment) throw new ApiError(503, 'Screenshot attachment preparation is temporarily unavailable.');
  const prepare = service.prepareStepScreenshotCaptureAttachment;
  const result = await service.moveRequest(auth, contentId, () => {
    captureReadNotAborted(request.signal);
    return prepare(auth, projectId, contentId, generation, stepId, captureOperationId, request.signal);
  });
  captureReadNotAborted(request.signal);
  return Response.json(result, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}
