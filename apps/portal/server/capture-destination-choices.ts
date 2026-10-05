import { describeCaptureParents, describeCaptureEntries, validateCaptureTarget, validateCaptureParentPage, validateCaptureEntryPage,
  DocumentMoveConflict, DraftValidationError, type CaptureTarget } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { draftIdPattern, requiredDraftId } from './content-validation';
import { captureReadNotAborted, checkedCaptureSource, unavailableCaptureDestination, type CaptureReviewSource } from './capture-destination-source';
export type CaptureChoiceReader = (auth: Session, projectId: string, target: CaptureTarget, signal: AbortSignal) => Promise<CaptureReviewSource>;
function choiceQuery(contentId: string, mode: 'parents' | 'entries', params: URLSearchParams) {
  const required = ['kind', 'generation', 'revision', ...(mode === 'entries' ? ['parentId'] : [])], allowed = [...required, 'page'];
  if (required.some(key => params.getAll(key).length !== 1) || [...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length !== 1))
    throw new ApiError(422, 'Choose a valid capture destination page.');
  const generation = params.get('generation')!, revision = params.get('revision')!, page = params.get('page') ?? '1';
  const parentId = mode === 'entries' ? params.get('parentId')! : null;
  if (!/^[1-9][0-9]*$/.test(generation) || !/^[1-9][0-9]*$/.test(revision) || !/^[1-9][0-9]*$/.test(page)
    || Number(page) > 1000000 || (parentId !== null && !draftIdPattern.test(parentId)))
    throw new ApiError(422, 'Choose a valid capture destination page.');
  try {
    return { target: validateCaptureTarget({ contentId, kind: params.get('kind'), expectedGeneration: Number(generation), expectedRevision: Number(revision) }),
      page: Number(page), parentId };
  } catch (error) {
    if (error instanceof DraftValidationError) throw new ApiError(422, 'Choose a valid capture destination page.');
    throw error;
  }
}
/** Fixed bounded reads only; each source reader must freshly authorize the exact saved target. */
export async function captureDestinationChoiceRoutes(request: Request, auth: Session | null, read: CaptureChoiceReader): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/capture-destinations\/([^/]+)\/(parents|entries)$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(404, 'This extension endpoint is unavailable.');
  const projectId = requiredDraftId(match[1]!), contentId = requiredDraftId(match[2]!), mode = match[3] as 'parents' | 'entries';
  const { target, page, parentId } = choiceQuery(contentId, mode, url.searchParams);
  captureReadNotAborted(request.signal);
  const source = await read(auth, projectId, target, request.signal);
  captureReadNotAborted(request.signal);
  const { content, state } = checkedCaptureSource(source, projectId, target);
  try {
    const result = mode === 'parents'
      ? validateCaptureParentPage({ content, ...describeCaptureParents(state, target.kind, page) }, { projectId, target, page })
      : validateCaptureEntryPage({ content, ...describeCaptureEntries(state, target.kind, parentId!, page) }, { projectId, target, parentId: parentId!, page });
    if (!result) throw unavailableCaptureDestination();
    captureReadNotAborted(request.signal);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch (error) {
    if (error instanceof DocumentMoveConflict) throw new ApiError(409, 'The selected Section or Chapter changed. Review the destination again.');
    if (error instanceof ApiError) throw error;
    throw unavailableCaptureDestination();
  }
}
