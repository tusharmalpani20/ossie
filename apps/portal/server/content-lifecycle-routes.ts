import {
  validateContentDeleteProposal, validateContentRestoreProposal, validateContentLifecycleReview, validateContentLifecycleResult,
  type ContentLifecycleKind, type ContentDeleteProposal, type ContentRestoreProposal,
} from '@ossie/shared';
import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';

type Action = 'delete' | 'restore';
export type ContentLifecycleService = {
  moveRequest<T>(auth:Session,contentId:string,work:()=>Promise<T>):Promise<T>;
  reviewLifecycle(auth:Session,contentId:string,kind:ContentLifecycleKind,signal?:AbortSignal):Promise<unknown>;
  readLifecycleOperation(auth:Session,contentId:string,kind:ContentLifecycleKind,operationId:string,action:Action,signal?:AbortSignal):Promise<unknown>;
  changeLifecycle(auth:Session,contentId:string,operationId:string,action:Action,proposal:ContentDeleteProposal|ContentRestoreProposal,signal?:AbortSignal):Promise<unknown>;
};
function queryKind(url:URL):ContentLifecycleKind {
  if ([...url.searchParams.keys()].length !== 1 || url.searchParams.getAll('kind').length !== 1)
    throw new ApiError(422,'Choose the exact Content kind.');
  const kind=url.searchParams.get('kind');
  if (kind !== 'document' && kind !== 'demo') throw new ApiError(422,'Choose the exact Content kind.');
  return kind;
}
function notAborted(request:Request) {
  if(request.signal.aborted)throw new ApiError(408,'The Content lifecycle request was interrupted.');
}
const unavailableService=()=>new ApiError(503,'Content lifecycle management is temporarily unavailable.');

export async function contentLifecycleRoutes(
  request:Request,auth:Session|null,service?:Partial<ContentLifecycleService>|null,origin?:string,
):Promise<Response|null> {
  const url=new URL(request.url);
  const reviewPath=/^\/api\/contents\/([^/]+)\/lifecycle$/.exec(url.pathname);
  const operationPath=/^\/api\/contents\/([^/]+)\/lifecycle-(delete|restore)-operations\/([^/]+)$/.exec(url.pathname);
  if(!reviewPath&&!operationPath)return null;
  if(!auth)throw new ApiError(401,'Sign in to continue.');
  const contentId=requiredDraftId((reviewPath??operationPath)![1]!);
  if(request.method!=='GET'&&!(operationPath&&request.method==='POST'))
    throw new ApiError(405,'Use GET to review or check Content lifecycle, or POST to confirm its operation.');
  const operationId=operationPath?.[3];
  if(operationId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(operationId))
    throw new ApiError(404,'This Content lifecycle operation is unavailable.');
  const action=operationPath?.[2] as Action|undefined;
  const kind=request.method==='GET'?queryKind(url):null;
  if(request.method==='POST') {
    requirePortalOrigin(request,origin);
    if(url.search)throw new ApiError(422,'Submit the exact Content lifecycle proposal in JSON.');
  }
  if(!service?.moveRequest || (reviewPath?!service.reviewLifecycle:request.method==='GET'?!service.readLifecycleOperation:!service.changeLifecycle))
    throw unavailableService();
  notAborted(request);
  const response=await service.moveRequest(auth,contentId,async()=>{
    notAborted(request);
    let value:unknown,expectedKind:ContentLifecycleKind;
    if(reviewPath){expectedKind=kind!;value=await service.reviewLifecycle!(auth,contentId,expectedKind,request.signal);}
    else if(request.method==='GET'){
      expectedKind=kind!;value=await service.readLifecycleOperation!(auth,contentId,expectedKind,operationId!,action!,request.signal);
    }else{
      let body:Record<string,unknown>;
      try { body=await finishBody(request,16384); }
      catch(error) {
        notAborted(request);
        if(error instanceof ApiError) {
          if(error.status===400)throw new ApiError(400,'The Content lifecycle proposal is invalid JSON.');
          if(error.status===413)throw new ApiError(413,'The Content lifecycle proposal is too large.');
          if(error.status===408)throw new ApiError(408,'The Content lifecycle request was interrupted.');
        }
        throw error;
      }
      const proposal=action==='delete'?validateContentDeleteProposal(body):validateContentRestoreProposal(body);
      if(!proposal)throw new ApiError(422,'Review the exact Content lifecycle proposal.');
      expectedKind=proposal.kind;notAborted(request);
      value=await service.changeLifecycle!(auth,contentId,operationId!,action!,proposal,request.signal);
    }
    notAborted(request);
    if(reviewPath){
      const validated=validateContentLifecycleReview(value);
      if(!validated||validated.content.id!==contentId||validated.content.kind!==expectedKind)throw unavailableService();
      return validated;
    }
    const validated=validateContentLifecycleResult(value),operation=validated?.operation;
    if(!validated||validated.review.content.id!==contentId||validated.review.content.kind!==expectedKind
      ||(operation&&(operation.operationId!==operationId||operation.action!==action||operation.actorId!==auth.user_id))
      ||(request.method==='POST'&&!operation))throw unavailableService();
    return validated;
  });
  return Response.json(response,{headers:{'Cache-Control':'no-store, private'}});
}
