import {validateOrganizationOverview,type OrganizationOverview} from '@ossie/shared';
import type {SQL} from 'bun';
import {ApiError,authenticatedMutation,assertCurrentSession,type Session} from './core';
import {requiredDraftId} from './content-validation';
import {organizationAccess,projectSelect} from './projects';
const unavailable=()=>new ApiError(503,'This Organization overview could not be checked. Try again.');
const notAborted=(signal:AbortSignal)=>{if(signal.aborted)throw new ApiError(408,'The Organization overview check was interrupted.');};
export async function readOrganizationOverview(db:SQL,auth:Session,organizationId:string,signal:AbortSignal):Promise<OrganizationOverview>{
 notAborted(signal);
 return authenticatedMutation(db,auth,async tx=>{
  await organizationAccess(tx,auth,organizationId);notAborted(signal);
  // One statement snapshot keeps totals and the bounded recent list coherent.
  // Reuse the identical inherited-Admin/direct-Project read selection.
  const rows=await tx.unsafe(`WITH authorized_projects AS (
   ${projectSelect} AND p.organization_id=$2::ulid AND p.deleted_at IS NULL
  ),active_content AS (
   SELECT c.id::text,c.project_id::text AS "projectId",p.name AS "projectName",c.kind,c.title,c.updated_at AS "updatedAt"
   FROM contents c JOIN authorized_projects p ON p.id=c.project_id::text WHERE c.deleted_at IS NULL AND c.organization_id=$2::ulid
  ),recent AS (
   SELECT * FROM active_content ORDER BY date_trunc('milliseconds',"updatedAt") DESC,id DESC LIMIT 6
  ) SELECT json_build_object('projects',(SELECT count(*)::int FROM authorized_projects),
    'documents',(SELECT count(*)::int FROM active_content WHERE kind='document'),
    'demos',(SELECT count(*)::int FROM active_content WHERE kind='demo'),
    'members',(SELECT count(*)::int FROM organization_memberships WHERE organization_id=$2::ulid)) AS totals,
   (SELECT coalesce(json_agg(recent ORDER BY date_trunc('milliseconds',recent."updatedAt") DESC,recent.id DESC),'[]'::json) FROM recent) AS recent`,[auth.user_id,organizationId]);
  await assertCurrentSession(tx,auth);notAborted(signal);
  const row=rows[0];if(!row||!Array.isArray(row.recent))throw unavailable();
  // PostgreSQL JSON timestamps retain microseconds/offsets. The public DTO's
  // millisecond UTC representation matches the SQL tie-break precision above.
  const recent=row.recent.map((item:Record<string,unknown>)=>{const timestamp=typeof item?.updatedAt==='string'&&item.updatedAt.length<=40?Date.parse(item.updatedAt):NaN;
   return {...item,updatedAt:Number.isFinite(timestamp)?new Date(timestamp).toISOString():null};});
  const result=validateOrganizationOverview({organizationId,totals:row.totals,recent},organizationId);if(!result)throw unavailable();return result;
 });
}
export async function organizationOverviewRoutes(db:SQL,request:Request,auth:Session|null):Promise<Response|null>{
 const url=new URL(request.url),match=/^\/api\/organizations\/([^/]+)\/overview$/.exec(url.pathname);if(!match)return null;
 if(!auth)throw new ApiError(401,'Sign in to continue.');if(request.method!=='GET')throw new ApiError(404,'This endpoint is unavailable.');if(url.search||request.body!==null)throw new ApiError(422,'Organization overview does not accept query fields or a body.');
 return Response.json(await readOrganizationOverview(db,auth,requiredDraftId(match[1]!),request.signal),{headers:{'Cache-Control':'no-store, private'}});
}
