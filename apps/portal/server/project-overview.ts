import {validateProjectOverview,type ProjectOverview} from '@ossie/shared';
import type {SQL} from 'bun';
import {ApiError,authenticatedMutation,assertCurrentSession,type Session} from './core';
import {requiredDraftId} from './content-validation';
import {projectAccess} from './projects';
import {contentSelect} from './content-store';
import {overviewWorkflow} from './project-overview-workflow';
const unavailable=()=>new ApiError(503,'This Project overview could not be checked. Try again.');
const notAborted=(signal:AbortSignal)=>{if(signal.aborted)throw new ApiError(408,'The Project overview check was interrupted.');};
export async function readProjectOverview(db:SQL,auth:Session,projectId:string,signal:AbortSignal):Promise<ProjectOverview>{
 notAborted(signal);
 return authenticatedMutation(db,auth,async tx=>{
  const project=await projectAccess(tx,auth,projectId);notAborted(signal);
  // Canonical counts and all cards/recent rows use one active authorized snapshot.
  const rows=await tx.unsafe(`WITH as_of AS MATERIALIZED (SELECT clock_timestamp() AS at),active_content AS (
   ${contentSelect} WHERE c.project_id=$1::ulid AND c.organization_id=$2::ulid AND c.deleted_at IS NULL
  ),recent AS (
   SELECT r.id,r."projectId",r.kind,r.title,r."updatedAt",r."stepCount",r."screenCount",
    CASE WHEN r.kind='document' THEN EXISTS(SELECT 1 FROM document_publications p WHERE p.content_id=r.id::ulid AND p.project_id=$1::ulid)
     ELSE EXISTS(SELECT 1 FROM demo_publications p WHERE p.content_id=r.id::ulid AND p.project_id=$1::ulid) END AS "hasPublication"
   FROM active_content r ORDER BY date_trunc('milliseconds',r."updatedAt") DESC,r.id DESC LIMIT 6
  ),latest_publications AS (
   SELECT DISTINCT ON (pub.content_id) pub.* FROM (
    SELECT id,content_id,source_history_id,published_at,canonical_text,'document'::text AS kind FROM document_publications WHERE project_id=$1::ulid
    UNION ALL SELECT id,content_id,source_history_id,published_at,canonical_text,'demo'::text AS kind FROM demo_publications WHERE project_id=$1::ulid
   ) pub JOIN active_content c ON c.id=pub.content_id::text AND c.kind=pub.kind
   ORDER BY pub.content_id,pub.published_at DESC,pub.id DESC
  ),work_candidates AS (
   SELECT r.id,r."projectId",r.kind,r.title,r."updatedAt",r."updatedBy",r."stepCount",r."screenCount",
    (p.id IS NOT NULL) AS "hasPublication",p.id::text AS "publicationId",encode(d.encoded_state,'base64') AS state,d.projection
   FROM active_content r JOIN content_drafts d ON d.content_id=r.id::ulid
   LEFT JOIN latest_publications p ON p.content_id=r.id::ulid
   LEFT JOIN content_history h ON h.id=p.source_history_id AND h.content_id=r.id::ulid AND h.project_id=$1::ulid
   WHERE p.id IS NULL OR h.projection IS DISTINCT FROM d.projection
   ORDER BY date_trunc('milliseconds',r."updatedAt") DESC,r.id DESC LIMIT 6
  ),active_links AS (
   SELECT l.id,l.content_id::text AS "contentId",'document'::text AS kind,l.name,c.title AS "contentTitle",l.expires_at AS "expiresAt" FROM document_links l JOIN document_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
    JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE l.project_id=$1::ulid AND c.organization_id=$2::ulid AND c.kind='document' AND c.deleted_at IS NULL
     AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>(SELECT at FROM as_of))
   UNION ALL
   SELECT l.id,l.content_id::text AS "contentId",'demo'::text AS kind,l.name,c.title AS "contentTitle",l.expires_at AS "expiresAt" FROM demo_links l JOIN demo_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
    JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE l.project_id=$1::ulid AND c.organization_id=$2::ulid AND c.kind='demo' AND c.deleted_at IS NULL
     AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>(SELECT at FROM as_of))
  ) SELECT json_build_object('documents',(SELECT count(*)::int FROM active_content WHERE kind='document'),
    'demos',(SELECT count(*)::int FROM active_content WHERE kind='demo'),
    'mediaAssets',(SELECT count(*)::int FROM media_assets a JOIN projects p ON p.id=a.project_id WHERE a.project_id=$1::ulid AND p.organization_id=$2::ulid AND p.deleted_at IS NULL),
    'activeLinks',(SELECT count(*)::int FROM active_links)) AS totals,
   (SELECT coalesce(json_agg(recent ORDER BY date_trunc('milliseconds',recent."updatedAt") DESC,recent.id DESC),'[]'::json) FROM recent) AS recent,
   json_build_object('publishedGuides',(SELECT count(*)::int FROM latest_publications),'asOf',(SELECT at FROM as_of),
    'published',(SELECT coalesce(json_agg(published ORDER BY "publishedAt" DESC,"publicationId" DESC),'[]'::json) FROM (
     SELECT content_id::text AS "contentId",id::text AS "publicationId",kind,canonical_text::json->>'title' AS title,date_trunc('milliseconds',published_at) AS "publishedAt"
     FROM latest_publications ORDER BY date_trunc('milliseconds',published_at) DESC,id DESC LIMIT 6
    ) published),
    'work',(SELECT coalesce(json_agg(work_candidates ORDER BY date_trunc('milliseconds',"updatedAt") DESC,id DESC),'[]'::json) FROM work_candidates),
    'expiringLinks',(SELECT coalesce(json_agg(expiring ORDER BY "expiresAt",id),'[]'::json) FROM (
     SELECT id::text,"contentId",kind,name,"contentTitle","expiresAt" FROM active_links
     WHERE "expiresAt" <= (SELECT at FROM as_of)+interval '7 days' ORDER BY "expiresAt",id LIMIT 3
    ) expiring)) AS workflow`,[projectId,project.organizationId]);
  await assertCurrentSession(tx,auth);notAborted(signal);
  const row=rows[0];if(!row||!Array.isArray(row.recent))throw unavailable();
  // PostgreSQL JSON preserves microseconds; wire UTC milliseconds match SQL order.
  const recent=row.recent.map((item:Record<string,unknown>)=>{
   const time=typeof item?.updatedAt==='string'&&item.updatedAt.length<=40?Date.parse(item.updatedAt):NaN;
   return {id:item?.id,projectId:item?.projectId,kind:item?.kind,title:item?.title,updatedAt:Number.isFinite(time)?new Date(time).toISOString():null,hasPublication:item?.hasPublication,...(item?.kind==='document'?{stepCount:item.stepCount}:{screenCount:item?.screenCount})};
  });
  const workflow=row.workflow===undefined?undefined:await overviewWorkflow(tx,projectId,row.workflow);
  await assertCurrentSession(tx,auth);notAborted(signal);
  const result=validateProjectOverview({projectId,totals:row.totals,recent,...(workflow?{workflow}:{})},projectId);if(!result)throw unavailable();return result;
 });
}
export async function projectOverviewRoutes(db:SQL,request:Request,auth:Session|null):Promise<Response|null>{
 const url=new URL(request.url),match=/^\/api\/projects\/([^/]+)\/overview$/.exec(url.pathname);if(!match)return null;
 if(!auth)throw new ApiError(401,'Sign in to continue.');if(request.method!=='GET')throw new ApiError(404,'This endpoint is unavailable.');if(url.search||request.body!==null)throw new ApiError(422,'Project overview does not accept query fields or a body.');
 return Response.json(await readProjectOverview(db,auth,requiredDraftId(match[1]!),request.signal),{headers:{'Cache-Control':'no-store, private'}});
}
