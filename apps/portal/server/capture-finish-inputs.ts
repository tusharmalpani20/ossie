import type {TransactionSQL} from 'bun';
import type {CaptureDraftInput} from '@ossie/shared';
import {ApiError} from './core';
import {reviewedCaptureActions} from './content-validation';
import {captureReadNotAborted} from './capture-destination-source';
import {verifiedLibraryScreenshot} from './document-screenshot';
import type {MediaStorage} from './media-storage';

/** Caller holds current actor/Project/live Capture Session authority and its session row lock. */
export async function readCaptureFinishInputs(tx:TransactionSQL,storage:MediaStorage,projectId:string,sessionId:string,
 rawActions:unknown,signal:AbortSignal):Promise<CaptureDraftInput[]>{
 const actions=reviewedCaptureActions(rawActions),inputs:CaptureDraftInput[]=[];
 captureReadNotAborted(signal);
 for(const reviewed of actions){
  // Capture actions are immutable while the locked live session retains its claim.
  const row=(await tx`SELECT a.asset_id::text,a.source_url,a.click_x,a.click_y,m.width,m.height
   FROM capture_actions a JOIN media_assets m ON m.id=a.asset_id AND m.project_id=a.project_id
   WHERE a.id=${reviewed.actionId} AND a.session_id=${sessionId} AND a.project_id=${projectId}
    AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=m.id AND r.project_id=${projectId}
     AND r.reference_kind='capture' AND r.reference_id=${sessionId})`)[0];
  captureReadNotAborted(signal);
  if(!row)throw new ApiError(422,'Review existing confirmed actions from this capture.');
  inputs.push({assetId:row.asset_id,width:row.width,height:row.height,sourceUrl:reviewed.includeSourceLink===false?null:row.source_url,
   click:{x:row.click_x,y:row.click_y},instruction:reviewed.instruction,altText:reviewed.altText,
   ...(Object.hasOwn(reviewed,'annotations')?{annotations:reviewed.annotations!}:{})});
 }
 const unavailable=()=>new ApiError(409,'A reviewed capture screenshot is unavailable. Recover its original image before Finish.');
 // Stable distinct-asset order matches other media mutations and avoids conflicting lock order.
 for(const assetId of [...new Set(inputs.map(input=>input.assetId))].sort()){
  captureReadNotAborted(signal);
  let original;
  try{original=await verifiedLibraryScreenshot(tx,storage,projectId,assetId);}catch{throw unavailable();}
  captureReadNotAborted(signal);
  if(inputs.some(input=>input.assetId===assetId&&(input.width!==original.width||input.height!==original.height)))throw unavailable();
 }
 return inputs;
}
