import type { SQL } from 'bun';
import { canManageProjectContent, validateProjectLinkTargets, type ProjectLinkTargetsQuery } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';

export function assertLinkTargetRequest(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The Link target request was interrupted.');
}

export function readProjectLinkTargets(db: SQL, auth: Session, projectId: string,
  query: ProjectLinkTargetsQuery, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertLinkTargetRequest(signal);
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
      throw new ApiError(401, 'Sign in to continue.');
    const project = await projectAccess(tx, auth, projectId);
    assertLinkTargetRequest(signal);
    // Discovery returns current labels and immutable references only. Create
    // separately verifies the chosen copy; this read never loads saved pixels or Drafts.
    // Sort at the canonical receipt's millisecond precision before the ID tie-breaker.
    const result = (await tx`WITH eligible AS MATERIALIZED (
      SELECT p.id,p.published_at,c.id AS content_id,c.title,'document'::text AS kind
      FROM document_publications p JOIN contents c ON c.id=p.content_id AND c.project_id=p.project_id
      WHERE p.project_id=${projectId} AND c.kind='document' AND c.deleted_at IS NULL
        AND (${query.kind}='all' OR ${query.kind}='document') AND position(lower(${query.q}) in lower(c.title))>0
      UNION ALL
      SELECT p.id,p.published_at,c.id AS content_id,c.title,'demo'::text AS kind
      FROM demo_publications p JOIN contents c ON c.id=p.content_id AND c.project_id=p.project_id
      WHERE p.project_id=${projectId} AND c.kind='demo' AND c.deleted_at IS NULL
        AND (${query.kind}='all' OR ${query.kind}='demo') AND position(lower(${query.q}) in lower(c.title))>0
    ), page AS (SELECT * FROM eligible ORDER BY date_trunc('milliseconds',published_at) DESC,id DESC LIMIT 25 OFFSET ${(query.page - 1) * 25})
    SELECT (SELECT count(*)::float8 FROM eligible) AS total,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('content',jsonb_build_object('id',content_id::text,
        'projectId',${projectId}::text,'kind',kind,'title',title),'publication',jsonb_build_object('id',id::text,
        'publishedAt',published_at)) ORDER BY date_trunc('milliseconds',published_at) DESC,id DESC),'[]'::jsonb) FROM page) AS items`)[0];
    const items = result.items.map((item: { content: unknown; publication: { id: string; publishedAt: string } }) => ({
      ...item, publication: { ...item.publication, publishedAt: new Date(item.publication.publishedAt).toISOString() },
    }));
    const receipt = validateProjectLinkTargets({ projectId, canManage: canManageProjectContent(project.role),
      ...query, pageSize: 25, total: result.total, items });
    if (!receipt) throw new ApiError(503, 'Published targets could not be loaded. Try again.');
    await assertCurrentSession(tx, auth);
    assertLinkTargetRequest(signal);
    return receipt;
  });
}
