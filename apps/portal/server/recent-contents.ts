import {validateRecentContents,type RecentContents} from '@ossie/shared';
import type {SQL} from 'bun';
import {ApiError,authenticatedMutation,assertCurrentSession,type Session} from './core';
import {requiredDraftId} from './content-validation';
import {projectAccess} from './projects';
import {contentSelect} from './content-store';
const notAborted=(signal:AbortSignal)=>{if(signal.aborted)throw new ApiError(408,'The recent Content check was interrupted.');};
export async function readRecentContents(db:SQL,auth:Session,projectId:string,signal:AbortSignal):Promise<RecentContents>{
 notAborted(signal);
 return authenticatedMutation(db,auth,async tx=>{
  await projectAccess(tx,auth,projectId);notAborted(signal);
  // Reuse canonical Draft counts. Only active same-Project Content is returned;
  // Publication existence says nothing about whether today's Draft edits are published.
  // Date JSON carries milliseconds; use that same precision before the ID tie-breaker.
  const rows=await tx.unsafe(`SELECT recent.id,recent."projectId",recent.kind,recent.title,recent."updatedAt",recent."stepCount",recent."screenCount",
   CASE WHEN recent.kind='document' THEN EXISTS(SELECT 1 FROM document_publications p WHERE p.content_id=recent.id::ulid AND p.project_id=recent."projectId"::ulid)
    ELSE EXISTS(SELECT 1 FROM demo_publications p WHERE p.content_id=recent.id::ulid AND p.project_id=recent."projectId"::ulid) END AS "hasPublication"
   FROM (${contentSelect} WHERE c.project_id=$1::ulid AND c.deleted_at IS NULL) recent
   ORDER BY date_trunc('milliseconds',recent."updatedAt") DESC,recent.id DESC LIMIT 6`,[projectId]);
  await assertCurrentSession(tx,auth);notAborted(signal);
  const items=rows.map((row:Record<string,unknown>)=>({id:row.id,projectId:row.projectId,kind:row.kind,title:row.title,
   updatedAt:row.updatedAt instanceof Date&&Number.isFinite(row.updatedAt.getTime())?row.updatedAt.toISOString():row.updatedAt,
   hasPublication:row.hasPublication,...(row.kind==='document'?{stepCount:row.stepCount}:{screenCount:row.screenCount})}));
  const result=validateRecentContents({projectId,items},projectId);if(!result)throw new ApiError(503,'Recent Content could not be checked. Try again.');
  return result;
 });
}
/** Bearer-only extension dispatch supplies auth. No caller query/body or portal proxy. */
export async function recentContentRoutes(db:SQL,request:Request,auth:Session|null):Promise<Response|null>{
 const url=new URL(request.url),match=/^\/api\/extension\/projects\/([^/]+)\/recent-contents$/.exec(url.pathname);if(!match)return null;
 if(!auth)throw new ApiError(401,'Sign in to continue.');if(request.method!=='GET')throw new ApiError(404,'This extension endpoint is unavailable.');
 if(url.search||request.body!==null)throw new ApiError(422,'Recent Content does not accept query fields or a body.');
 return Response.json(await readRecentContents(db,auth,requiredDraftId(match[1]!),request.signal),{headers:{'Cache-Control':'no-store, private'}});
}
