import { DraftValidationError, validateCaptureDestination } from '@ossie/shared';
import { ApiError } from './core';
import { exactFields } from './capture-validation';
import { contentOperation, reviewedCaptureActions } from './content-validation';

function existingDestination(value: unknown) {
  try {
    const target = validateCaptureDestination(value);
    if (target.type !== 'existing') throw new DraftValidationError();
    return target;
  } catch (error) {
    if (error instanceof DraftValidationError) throw new ApiError(422, 'Review the existing Draft destination.');
    throw error;
  }
}

/** Preparation only. Caller supplies the server-held frozen target and freshly authorizes current fences. */
export function existingCaptureFinishProposal(body: unknown, frozen: unknown) {
  exactFields(body, ['operationId', 'revision', 'destination', 'actions']);
  if (Object.keys(body).length !== 4) throw new ApiError(422, 'Review all required capture fields.');
  const operationId = contentOperation(body.operationId);
  if (typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision) || body.revision < 1 || body.revision > 1000000000)
    throw new ApiError(422, 'Review the current Capture Session revision.');
  const destination = existingDestination(body.destination), original = existingDestination(frozen);
  // A fresh explicit review can refresh authoring fences, never retarget the captured batch.
  if (destination.kind !== original.kind || destination.contentId !== original.contentId
    || JSON.stringify(destination.placement) !== JSON.stringify(original.placement))
    throw new ApiError(409, 'The reviewed destination differs from the original capture destination.');
  const actions = reviewedCaptureActions(body.actions);
  if (destination.kind === 'demo' && actions.some(action => Object.hasOwn(action, 'annotations') || Object.hasOwn(action, 'includeSourceLink')))
    throw new ApiError(422, 'Screenshot annotations and source links are supported for captured Document Steps.');
  return { operationId, revision: body.revision, destination, actions };
}
