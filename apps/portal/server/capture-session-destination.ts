import {validateCaptureDestination,type CaptureDestination} from '@ossie/shared';
import {ApiError} from './core';
export type StoredCaptureDestination = {kind:unknown;state:unknown;contentId:unknown;destinationType:unknown;frozenDestination:unknown};
const corrupt = () => new ApiError(503,'The original Capture Session destination could not be confirmed.');

/** Stored binding only; captureAccess still supplies current actor/instance/Project/session authority. */
export function readStoredCaptureDestination(row:StoredCaptureDestination):Extract<CaptureDestination,{type:'existing'}>|null {
 if (typeof row.kind !== 'string' || typeof row.state !== 'string'
  || !['document','demo'].includes(row.kind) || !['active','paused','discarded','expired','finished'].includes(row.state)) throw corrupt();
 if (row.destinationType === 'new') {
  if (row.frozenDestination !== null) throw corrupt();
  return null;
 }
 if (row.destinationType !== 'existing') throw corrupt();
 // Expiry can precede the cleanup worker; neither pending nor erased target facts may be disclosed.
 if (row.state === 'expired') throw new ApiError(410,'This capture operation is no longer available. Start a new Capture Session.');
 let parsed:CaptureDestination;
 try {parsed=validateCaptureDestination(row.frozenDestination);} catch {throw corrupt();}
 if (parsed.type !== 'existing' || parsed.kind !== row.kind
  || (row.state === 'finished' && row.contentId !== parsed.contentId)) throw corrupt();
 return parsed;
}
export function requireNewCaptureDestination(receipt:{destination?:CaptureDestination}):void {
 if (receipt.destination?.type === 'existing') throw new ApiError(422,'Review the original existing Draft destination before Finish.');
}
