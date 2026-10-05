import { describeCaptureGap, DocumentMoveConflict, DraftValidationError, validateCaptureDestination,
 validateCaptureDestinationReview, type CaptureDestination, type CaptureDestinationReview } from '@ossie/shared';
import { ApiError } from './core';
import { checkedCaptureSource, unavailableCaptureDestination, type CaptureReviewSource } from './capture-destination-source';
export type CaptureDestinationFreeze = { destination: Extract<CaptureDestination,{type:'existing'}>; review: CaptureDestinationReview };

/** Copies saved geometry for a later atomic Start. This helper neither authorizes nor persists the destination. */
export function prepareCaptureDestinationFreeze(source: CaptureReviewSource,projectId:string,raw:unknown):CaptureDestinationFreeze {
 let destination: Extract<CaptureDestination,{type:'existing'}>;
 try {
  const parsed = validateCaptureDestination(raw);
  if (parsed.type !== 'existing') throw new DraftValidationError();
  destination = parsed;
 } catch (error) {
  if (error instanceof DraftValidationError) throw new ApiError(422,'Review the existing Draft destination.');
  throw error;
 }
 const { content,state } = checkedCaptureSource(source,projectId,destination);
 try {
  const gap = describeCaptureGap(state,destination.kind,destination.placement);
  const review = validateCaptureDestinationReview({content,gap},{projectId,destination});
  if (!review) throw unavailableCaptureDestination();
  return {destination,review};
 } catch (error) {
  if (error instanceof DocumentMoveConflict) throw new ApiError(409,'The insertion position changed. Review the current destination again.');
  if (error instanceof ApiError) throw error;
  throw unavailableCaptureDestination();
 }
}
