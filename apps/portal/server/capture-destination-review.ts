import { describeCaptureGap, DocumentMoveConflict, DraftValidationError, validateCaptureDestination, validateCaptureDestinationReview,
  type CaptureDestination } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { checkedCaptureSource, captureReadNotAborted, unavailableCaptureDestination, type CaptureReviewSource } from './capture-destination-source';
export { readCaptureDestinationSource as readCaptureReviewSource, type CaptureReviewSource } from './capture-destination-source';

export type ExistingCaptureDestination = Extract<CaptureDestination, { type: 'existing' }>;
export type CaptureReviewReader = (auth: Session, projectId: string, destination: ExistingCaptureDestination, signal: AbortSignal) => Promise<CaptureReviewSource>;
function destinationQuery(contentId: string, params: URLSearchParams): ExistingCaptureDestination {
  const keys = ['kind', 'generation', 'revision', 'parentId', 'previousId', 'nextId'];
  if (keys.some(key => params.getAll(key).length !== 1) || [...params.keys()].some(key => !keys.includes(key)))
    throw new ApiError(422, 'Review the existing Draft destination.');
  const kind = params.get('kind'), generation = params.get('generation')!, revision = params.get('revision')!;
  if (!/^[1-9][0-9]*$/.test(generation) || !/^[1-9][0-9]*$/.test(revision)) throw new ApiError(422, 'Review the existing Draft destination.');
  const previous = params.get('previousId') || null, next = params.get('nextId') || null, parent = params.get('parentId');
  try {
    return validateCaptureDestination({ type: 'existing', kind, contentId, expectedGeneration: Number(generation), expectedRevision: Number(revision),
      placement: kind === 'document' ? { sectionId: parent, previousBlockId: previous, nextBlockId: next }
        : { chapterId: parent, previousScreenId: previous, nextScreenId: next } }) as ExistingCaptureDestination;
  } catch (error) {
    if (error instanceof DraftValidationError) throw new ApiError(422, 'Review the existing Draft destination.');
    throw error;
  }
}
/** Fixed scoped read only. Reader must hold current Project/Content/session authority through its snapshot. */
export async function captureDestinationReviewRoutes(request: Request, auth: Session | null, read: CaptureReviewReader): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/capture-destinations\/([^/]+)\/review$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(404, 'This extension endpoint is unavailable.');
  const projectId = requiredDraftId(match[1]!), contentId = requiredDraftId(match[2]!);
  const destination = destinationQuery(contentId, url.searchParams);
  captureReadNotAborted(request.signal);
  const source = await read(auth, projectId, destination, request.signal);
  captureReadNotAborted(request.signal);
  const { content, state } = checkedCaptureSource(source, projectId, destination);
  try {
    const gap = describeCaptureGap(state, destination.kind, destination.placement);
    const result = validateCaptureDestinationReview({ content, gap }, { projectId, destination });
    if (!result) throw unavailableCaptureDestination();
    captureReadNotAborted(request.signal);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch (error) {
    if (error instanceof DocumentMoveConflict) throw new ApiError(409, 'The insertion position changed. Review the current destination again.');
    if (error instanceof ApiError) throw error;
    throw unavailableCaptureDestination();
  }
}

