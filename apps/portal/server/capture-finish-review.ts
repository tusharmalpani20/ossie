import type {SQL} from 'bun';
import {validateCaptureDestination,validateCaptureFinishDestinationReview,type CaptureDestination} from '@ossie/shared';
import {ApiError,assertCurrentSession,authenticatedMutation,type Session} from './core';
import {requiredDraftId} from './content-validation';
import {captureAccess,requireLiveCapture} from './capture-store';
import {captureReadNotAborted,readCaptureDestinationSourceInTransaction,unavailableCaptureDestination,type CaptureReviewSource} from './capture-destination-source';
import {prepareCaptureDestinationFreeze} from './capture-destination-freeze';
export type CaptureFinishReviewSnapshot={captureSessionId:string;projectId:string;captureRevision:number;confirmedCount:number;
 destination:Extract<CaptureDestination,{type:'existing'}>;source:CaptureReviewSource};
export type CaptureFinishReviewReader=(auth:Session,sessionId:string,signal:AbortSignal)=>Promise<CaptureFinishReviewSnapshot>;

/** Current saved source for the original actor/instance/origin capture; no caller target override. */
export async function readCaptureFinishReview(db:SQL,auth:Session,sessionId:string,instanceId:string,origin:string,signal:AbortSignal):Promise<CaptureFinishReviewSnapshot>{
 captureReadNotAborted(signal);
 return authenticatedMutation(db,auth,async tx=>{
  const {project,captureSession}=await captureAccess(tx,auth,sessionId,instanceId,origin);
  await requireLiveCapture(tx,sessionId);
  if(!['active','paused'].includes(captureSession.state))throw new ApiError(409,'Check the current Capture Session before destination review.');
  const destination=captureSession.destination;
  if(!destination||destination.type!=='existing')throw new ApiError(422,'This capture does not have an existing Draft destination.');
  const source=await readCaptureDestinationSourceInTransaction(tx,auth,project.id,destination,signal);
  await assertCurrentSession(tx,auth);await requireLiveCapture(tx,sessionId);captureReadNotAborted(signal);
  return {captureSessionId:sessionId,projectId:project.id,captureRevision:captureSession.revision,confirmedCount:captureSession.confirmedCount,destination,source};
 });
}
/** Read receipt only: current fences are explicit review facts, never a mutation or replacement destination. */
export async function captureFinishReviewRoutes(request:Request,auth:Session|null,read:CaptureFinishReviewReader):Promise<Response|null>{
 const url=new URL(request.url),match=/^\/api\/extension\/capture-sessions\/([^/]+)\/destination-review$/.exec(url.pathname);
 if(!match)return null;
 if(!auth)throw new ApiError(401,'Sign in to continue.');
 if(request.method!=='GET')throw new ApiError(404,'This extension endpoint is unavailable.');
 const sessionId=requiredDraftId(match[1]!);
 if([...url.searchParams.keys()].length)throw new ApiError(422,'Review the original Capture Session destination.');
 captureReadNotAborted(request.signal);
 const snapshot=await read(auth,sessionId,request.signal);
 captureReadNotAborted(request.signal);
 let original:CaptureDestination;
 try{original=validateCaptureDestination(snapshot.destination);}catch{throw unavailableCaptureDestination();}
 if(original.type!=='existing'||snapshot.captureSessionId!==sessionId)throw unavailableCaptureDestination();
 const {generation,revision}=snapshot.source.content;
 if(![generation,revision].every(value=>Number.isSafeInteger(value)&&value>=1&&value<=1000000000))throw unavailableCaptureDestination();
 const {destination,review}=prepareCaptureDestinationFreeze(snapshot.source,snapshot.projectId,{...original,expectedGeneration:generation,expectedRevision:revision});
 const result=validateCaptureFinishDestinationReview({captureSessionId:sessionId,captureRevision:snapshot.captureRevision,
  confirmedCount:snapshot.confirmedCount,destination,review},{captureSessionId:sessionId,projectId:snapshot.projectId,destination:original});
 if(!result)throw unavailableCaptureDestination();
 captureReadNotAborted(request.signal);
 return Response.json(result,{headers:{'Cache-Control':'no-store, private'}});
}
