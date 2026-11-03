import type {TransactionSQL} from 'bun';
import type {CaptureDraftInput} from '@ossie/shared';
import {ApiError} from './core';
import {reviewedCaptureActions} from './content-validation';
import {captureReadNotAborted} from './capture-destination-source';
import {verifiedLibraryScreenshot} from './document-screenshot';
import type {MediaStorage} from './media-storage';

/** Caller holds current actor/Project/live Capture Session authority and its session row lock. */
export async function readCaptureFinishInputs(tx:TransactionSQL,storage:MediaStorage,projectId:string,sessionId:string,
 rawActions:unknown,signal:AbortSignal,actorId?:string):Promise<CaptureDraftInput[]>{
 const actions=reviewedCaptureActions(rawActions),inputs:CaptureDraftInput[]=[];
 captureReadNotAborted(signal);
 for(const reviewed of actions){
  // Capture actions are immutable while the locked live session retains its claim.
  const row=(await tx`SELECT a.asset_id::text,a.click_x,a.click_y,m.width,m.height
   FROM capture_actions a JOIN media_assets m ON m.id=a.asset_id AND m.project_id=a.project_id
   WHERE a.id=${reviewed.actionId} AND a.session_id=${sessionId} AND a.project_id=${projectId}
    AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=m.id AND r.project_id=${projectId}
     AND r.reference_kind='capture' AND r.reference_id=${sessionId})`)[0];
  captureReadNotAborted(signal);
  if(!row)throw new ApiError(422,'Review existing confirmed actions from this capture.');
  let assetId=row.asset_id;
  if(Object.hasOwn(reviewed,'redactionOperationId')){
   if(!actorId)throw new ApiError(422,'Review an authorized redacted copy for this capture.');
   // The caller cannot choose arbitrary media. Resolve only an exact initiating
   // actor receipt tied to this immutable action and its original source image.
   const derivative=(await tx`SELECT m.id::text,m.width,m.height FROM capture_redaction_operations r
    JOIN media_assets m ON m.id=r.asset_id AND m.project_id=r.project_id
    WHERE r.actor_id=${actorId} AND r.operation_id=${reviewed.redactionOperationId!}::uuid
     AND r.project_id=${projectId} AND r.session_id=${sessionId} AND r.action_id=${reviewed.actionId}
     AND r.source_asset_id=${row.asset_id} AND m.source_asset_id=r.source_asset_id AND m.source_type='derivative'
     AND m.width=r.width AND m.height=r.height
     AND EXISTS(SELECT 1 FROM capture_derivative_assets c WHERE c.session_id=${sessionId} AND c.project_id=${projectId} AND c.asset_id=m.id)
     AND EXISTS(SELECT 1 FROM media_references p WHERE p.asset_id=m.id AND p.project_id=${projectId}
      AND p.reference_kind='capture' AND p.reference_id=${sessionId})`)[0];
   captureReadNotAborted(signal);
   if(!derivative||derivative.width!==row.width||derivative.height!==row.height)
    throw new ApiError(422,'Review a confirmed redacted copy for this original capture action.');
   assetId=derivative.id;
  }
  // Retain source choices in the proposal for receipt matching, but do not create new Step source links.
  inputs.push({assetId,width:row.width,height:row.height,sourceUrl:null,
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
