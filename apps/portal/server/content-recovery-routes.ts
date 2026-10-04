import { parseContentRecoveryQuery, validateContentRecoveryPage, type ContentRecoveryQuery } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { draftIdPattern } from './content-validation';

export type ContentRecoveryService = {
  readRecovery(auth:Session,projectId:string,query:ContentRecoveryQuery,signal?:AbortSignal):Promise<unknown>;
};
function notAborted(request:Request){
  if(request.signal.aborted)throw new ApiError(408,'The Content recovery request was interrupted.');
}
/** HTTP grammar and projection only; the service establishes fresh management authority. */
export async function contentRecoveryRoutes(
  request:Request,auth:Session|null,service?:Partial<ContentRecoveryService>|null,
):Promise<Response|null>{
  const url=new URL(request.url),match=/^\/api\/projects\/([^/]+)\/deleted-contents$/.exec(url.pathname);
  if(!match)return null;
  if(!auth)throw new ApiError(401,'Sign in to continue.');
  const projectId=match[1]!;
  if(!draftIdPattern.test(projectId))throw new ApiError(404,'This Project is unavailable.');
  if(request.method!=='GET')throw new ApiError(405,'Use GET to review deleted Content.');
  const query=parseContentRecoveryQuery(url.searchParams);
  if(!query)throw new ApiError(422,'Choose valid Content recovery search and pagination.');
  if(!service?.readRecovery)throw new ApiError(503,'Content recovery is temporarily unavailable.');
  notAborted(request);
  // Keep the requested echo independent of any service-side mutation of its input.
  const value=await service.readRecovery(auth,projectId,{...query},request.signal);
  notAborted(request);
  const page=validateContentRecoveryPage(value);
  if(!page||page.projectId!==projectId||page.query.kind!==query.kind||page.query.q!==query.q
    ||page.query.sort!==query.sort||page.query.page!==query.page||page.query.pageSize!==query.pageSize)
    throw new ApiError(503,'The Content recovery response could not be confirmed.');
  return Response.json(page,{headers:{'Cache-Control':'no-store, private'}});
}
