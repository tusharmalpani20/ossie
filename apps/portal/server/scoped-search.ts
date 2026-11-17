import type { SQL } from 'bun';
import { SCOPED_SEARCH_MAX_QUERY, validateScopedSearchResult, type ScopedSearchResult } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { organizationAccess, projectAccess, projectSelect } from './projects';
import { requiredDraftId } from './content-validation';

// Only current visible projection text is searchable. Never stringify whole JSON:
// source URLs, link attributes, assets, retained hidden units and history are private metadata.
export const scopedSearchVisibleText = `SELECT leaf #>> '{}' AS text FROM (
 SELECT jsonb_path_query(d.projection, '$.sections[*].title') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.sections[*].blocks[*].title') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.sections[*].blocks[*].body.**.text') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].title') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].title') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].body.**.text') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].overlays[*].title') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].overlays[*].body') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].overlays[*].body.**.text') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].overlays[*].tooltip') AS leaf
 UNION ALL SELECT jsonb_path_query(d.projection, '$.chapters[*].screens[*].overlays[*].accessibleText') AS leaf
 ) fields WHERE jsonb_typeof(leaf)='string'`;

export async function scopedSearchRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/(organizations|projects)\/([^/]+)\/search$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'GET') throw new ApiError(404, 'This endpoint is unavailable.');
  const scope = match[1] === 'projects' ? 'project' : 'organization', scopeId = requiredDraftId(match[2]!);
  const query = (url.searchParams.get('q') ?? '').trim(), requestedPage = Number(url.searchParams.get('page') ?? '1');
  if (request.body !== null || [...url.searchParams.keys()].some(key => !['q', 'page'].includes(key)) || [...url.searchParams.keys()].some(key => url.searchParams.getAll(key).length !== 1) ||
    !query || query.length > SCOPED_SEARCH_MAX_QUERY || query.includes('\0') || !Number.isSafeInteger(requestedPage) || requestedPage < 1 || requestedPage > 1000000)
    throw new ApiError(422, 'Enter a search of 1–200 characters and a valid page.');
  const result = await authenticatedMutation(db, auth, async tx => {
    const organizationId = scope === 'project' ? (await projectAccess(tx, auth, scopeId)).organizationId as string : scopeId;
    if (scope === 'organization') await organizationAccess(tx, auth, organizationId);
    const rows = await tx.unsafe(`WITH authorized_projects AS MATERIALIZED (
      ${projectSelect} AND p.organization_id=$2::ulid AND p.deleted_at IS NULL AND ($3::text IS NULL OR p.id::text=$3)
    ), candidates AS (
      SELECT p.id,p.id AS "projectId",p.name AS "projectName",'project'::text AS kind,p.name AS title,p.description AS summary,''::text AS body
      FROM authorized_projects p WHERE $3::text IS NULL
      UNION ALL SELECT c.id::text,c.project_id::text,p.name,c.kind,c.title,c.summary,
        (SELECT coalesce(string_agg(text,' '),'') FROM (${scopedSearchVisibleText}) visible)
      FROM contents c JOIN authorized_projects p ON p.id=c.project_id::text JOIN content_drafts d ON d.content_id=c.id AND d.project_id=c.project_id
      WHERE c.organization_id=$2::ulid AND c.deleted_at IS NULL
    ), matches AS MATERIALIZED (
      SELECT *, CASE WHEN position(lower($4) in lower(title))>0 THEN 0 WHEN position(lower($4) in lower(summary))>0 THEN 1 ELSE 2 END AS relevance,
        CASE kind WHEN 'project' THEN 0 WHEN 'document' THEN 1 ELSE 2 END AS category
      FROM candidates WHERE position(lower($4) in lower(title))>0 OR position(lower($4) in lower(summary))>0 OR position(lower($4) in lower(body))>0
    ), totals AS (SELECT count(*)::int AS total FROM matches), paging AS (
      SELECT total,least($5::int,greatest(1,ceil(total/25.0)::int)) AS page FROM totals
    ), results AS (
      SELECT id,kind,title,"projectId","projectName",left(summary,240) AS snippet,category,relevance FROM matches
      ORDER BY category,relevance,lower(title),id LIMIT 25 OFFSET (SELECT (page-1)*25 FROM paging)
    ) SELECT total,page,(SELECT coalesce(json_agg(json_build_object('id',id,'kind',kind,'title',title,'projectId',"projectId",'projectName',"projectName",'snippet',snippet) ORDER BY category,relevance,lower(title),id),'[]'::json) FROM results) AS items FROM paging`,
      [auth.user_id, organizationId, scope === 'project' ? scopeId : null, query, requestedPage]);
    await assertCurrentSession(tx, auth);
    if (request.signal.aborted) throw new ApiError(408, 'Search was interrupted.');
    const response = validateScopedSearchResult({ scope, scopeId, query, ...rows[0], pageSize: 25 }, scope, scopeId, query);
    if (!response) throw new ApiError(503, 'Search results could not be checked. Try again.');
    return response;
  });
  return Response.json(result satisfies ScopedSearchResult, { headers: { 'Cache-Control': 'no-store, private' } });
}
