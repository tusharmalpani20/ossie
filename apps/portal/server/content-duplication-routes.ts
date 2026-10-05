import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { contentDuplicateProposal, type ContentDuplicateProposal } from './content-duplication-validation';
import type { reviewContentDuplicate, readContentDuplicateOperation, commitContentDuplicate } from './content-duplication-store';

export type ContentDuplicateService = {
  moveRequest<T>(auth:Session,scopeId:string,work:()=>Promise<T>):Promise<T>;
  reviewDuplicate(auth:Session,sourceContentId:string,signal?:AbortSignal):Promise<Awaited<ReturnType<typeof reviewContentDuplicate>>>;
  readDuplicateOperation(auth:Session,projectId:string,operationId:string,signal?:AbortSignal):Promise<Awaited<ReturnType<typeof readContentDuplicateOperation>>>;
  duplicateContent(auth:Session,projectId:string,operationId:string,proposal:ContentDuplicateProposal,signal?:AbortSignal):Promise<Awaited<ReturnType<typeof commitContentDuplicate>>>;
};
const unavailable=()=>new ApiError(503,'Draft duplication is temporarily unavailable.');
function notAborted(request:Request){if(request.signal.aborted)throw new ApiError(408,'The duplication request was interrupted.');}

/** API supplies readPortalSession; stores independently recheck that portal/session authority. */
export async function contentDuplicationRoutes(request:Request,auth:Session|null,service?:Partial<ContentDuplicateService>|null,origin?:string):Promise<Response|null>{
  const url=new URL(request.url),review=/^\/api\/contents\/([^/]+)\/duplicate-review$/.exec(url.pathname),operation=/^\/api\/projects\/([^/]+)\/content-duplicate-operations\/([^/]+)$/.exec(url.pathname);
  if(!review&&!operation)return null;
  if(!auth)throw new ApiError(401,'Sign in to continue.');
  const scopeId=requiredDraftId((review??operation)![1]!);
  if(request.method!=='GET'&&!(operation&&request.method==='POST'))throw new ApiError(405,'Use GET to review or check duplication, or POST to create a copy.');
  const rawOperationId=operation?.[2];
  if(rawOperationId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawOperationId))throw new ApiError(404,'This duplication operation is unavailable.');
  // PostgreSQL UUID equality is case-independent: gate and receipt identity must agree.
  const operationId=rawOperationId?.toLowerCase();
  if(request.method==='POST')requirePortalOrigin(request,origin);
  if(url.search)throw new ApiError(422,'Use the exact duplication endpoint without query fields.');
  if(!service?.moveRequest||(review?!service.reviewDuplicate:request.method==='GET'?!service.readDuplicateOperation:!service.duplicateContent))throw unavailable();
  notAborted(request);
  const result=await service.moveRequest(auth,scopeId,async()=>{
    notAborted(request);
    if(review){const value=await service.reviewDuplicate!(auth,scopeId,request.signal);notAborted(request);return value;}
    if(request.method==='GET'){const value=await service.readDuplicateOperation!(auth,scopeId,operationId!,request.signal);notAborted(request);return value;}
    let body:Record<string,unknown>;
    try{body=await finishBody(request,16384);}
    catch(error){
      notAborted(request);
      if(error instanceof ApiError){
        if(error.status===400)throw new ApiError(400,'The duplication proposal is invalid JSON.');
        if(error.status===413)throw new ApiError(413,'The duplication proposal is too large.');
        if(error.status===408)throw new ApiError(408,'The duplication request was interrupted.');
      }
      throw error;
    }
    const proposal=contentDuplicateProposal(body);notAborted(request);
    const value=await service.duplicateContent!(auth,scopeId,operationId!,proposal,request.signal);notAborted(request);return value;
  });
  notAborted(request);
  const status=request.method==='POST'&&'recovered' in result&&!result.recovered?201:200;
  return Response.json(result,{status,headers:{'Cache-Control':'no-store, private'}});
}
