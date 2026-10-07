import type {TransactionSQL} from 'bun';
import {ApiError,assertCurrentSession,type Session} from './core';
import {projectAccess,projectAudit} from './projects';
import {captureAccess,captureOperationLock,captureReceipt,expiredCapture} from './capture-store';
import {captureStartDigest,captureStartProposal,type CaptureStartProposal,type CaptureStartScope} from './capture-start-validation';
import {CAPTURE_RETENTION_DAYS} from './capture-validation';
import {captureReadNotAborted,readCaptureDestinationSourceInTransaction} from './capture-destination-source';
import {prepareCaptureDestinationFreeze} from './capture-destination-freeze';

/** Caller owns the authenticated transaction; existing admission requires the complete room Finish service. */
export async function startCaptureInTransaction(tx:TransactionSQL,auth:Session,rawScope:CaptureStartScope,
 rawProposal:CaptureStartProposal,signal:AbortSignal):Promise<{captureSession:Record<string,unknown>;recovered?:true}>{
 const scope={projectId:rawScope.projectId,instanceId:rawScope.instanceId,origin:rawScope.origin};
 const proposal=captureStartProposal(rawProposal),{operationId}=proposal;
 const proposalDigest=captureStartDigest(scope,proposal);
 captureReadNotAborted(signal);
 await captureOperationLock(tx,auth.user_id,operationId,'create');
 await assertCurrentSession(tx,auth);
 const project=await projectAccess(tx,auth,scope.projectId);
 captureReadNotAborted(signal);
 const prior=await tx`SELECT project_id::text,session_id::text,proposal_digest FROM capture_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
 if(prior[0]){
  if(!prior[0].session_id)throw expiredCapture();
  if(prior[0].proposal_digest!==proposalDigest)throw new ApiError(409,'This capture operation already has another destination. Check its saved outcome.');
  if(prior[0].project_id!==scope.projectId)throw new ApiError(503,'The original Capture Session destination could not be confirmed.');
  // Original recovery does not depend on today's authoring fences or gap still existing.
  const {captureSession}=await captureAccess(tx,auth,prior[0].session_id,scope.instanceId,scope.origin);
  if(captureSession.state==='expired')throw expiredCapture();
  if(captureSession.projectId!==scope.projectId||captureSession.organizationId!==project.organizationId)
   throw new ApiError(503,'The original Capture Session destination could not be confirmed.');
  const stored=captureSession.destination??{type:'new',kind:captureSession.kind};
  if(captureStartDigest(scope,{operationId,destination:stored})!==proposalDigest)
   throw new ApiError(503,'The original Capture Session destination could not be confirmed.');
  captureReadNotAborted(signal);
  return {captureSession,recovered:true};
 }
 let destination=proposal.destination;
 if(destination.type==='existing'){
  const source=await readCaptureDestinationSourceInTransaction(tx,auth,scope.projectId,destination,signal);
  destination=prepareCaptureDestinationFreeze(source,scope.projectId,destination).destination;
 }
 captureReadNotAborted(signal);
 const payload=destination.type==='existing'?JSON.stringify(destination):null;
 const rows=await tx`WITH started AS (SELECT clock_timestamp() AS at)
  INSERT INTO capture_sessions(actor_id,instance_id,origin,organization_id,project_id,kind,destination_type,frozen_destination,started_at,updated_at,recovery_deadline)
  SELECT ${auth.user_id},${scope.instanceId},${scope.origin},${project.organizationId},${scope.projectId},${destination.kind},${destination.type},${payload}::text::jsonb,
   at,at,at+${CAPTURE_RETENTION_DAYS}*interval '1 day' FROM started RETURNING id::text`;
 await tx`INSERT INTO capture_create_operations(actor_id,operation_id,project_id,session_id,proposal_digest)
  VALUES (${auth.user_id},${operationId},${scope.projectId},${rows[0].id},${proposalDigest})`;
 await projectAudit(tx,auth,project,'capture.session.started',{captureSessionId:rows[0].id,kind:destination.kind});
 await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${scope.projectId}`;
 const captureSession=await captureReceipt(tx,rows[0].id);
 await assertCurrentSession(tx,auth);
 captureReadNotAborted(signal);
 return {captureSession};
}
