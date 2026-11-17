import type { SQL, TransactionSQL } from 'bun';
import { validateProjectAnalytics, validateDemoAnalyticsSummary, type ProjectAnalyticsQuery, type DemoAnalyticsQuery } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { assertAnalyticsRequest } from './document-analytics-ingestion';
import { validateStoredDemoLinkRow } from './demo-links';
import { validateStoredDocumentLinkRow, type StoredDocumentLinkRow, type DocumentLinkCreationAudit, type DocumentLinkRevocationAudit } from './document-links';

type PageRow = Omit<StoredDocumentLinkRow, 'projectId' | 'contentId' | 'publicationId' | 'organizationSlug' | 'projectSlug' | 'creatorId' | 'creatorName' | 'created_at' | 'expires_at' | 'revoked_at'> & {
  project_id: string; content_id: string; publication_id: string; organization_slug: string; project_slug: string;
  created_by: string; creator_name: string; created_at: string; expires_at: string | null; revoked_at: string | null;
  kind: 'document' | 'demo'; content_title: string; published_at: string; views: number; started: number; completed: number;
};
const DAY = 86400000;
type AnalyticsScope = { kind: 'project' | 'demo'; id: string };
export function readProjectAnalytics(db: SQL, auth: Session, projectId: string,
  query: ProjectAnalyticsQuery, signal: AbortSignal) {
  return readAnalytics(db, auth, { kind: 'project', id: projectId }, query, signal);
}
export function readDemoAnalyticsSummary(db: SQL, auth: Session, contentId: string,
  query: DemoAnalyticsQuery, signal: AbortSignal) {
  return readAnalytics(db, auth, { kind: 'demo', id: contentId }, { ...query, kind: 'demo' }, signal);
}
async function readAnalytics(db: SQL, auth: Session, scope: AnalyticsScope,
  query: ProjectAnalyticsQuery, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertAnalyticsRequest(signal);
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
    const target = scope.kind === 'demo' ? (await tx`SELECT project_id::text FROM contents WHERE id=${scope.id}`)[0] : null;
    const projectId = scope.kind === 'project' ? scope.id : target?.project_id as string | undefined;
    if (!projectId) throw new ApiError(404, 'This Demo is unavailable.');
    await projectAccess(tx, auth, projectId);
    let content: { id: string; projectId: string; kind: 'demo'; title: string } | undefined;
    if (scope.kind === 'demo') {
      const row = (await tx`SELECT title FROM contents WHERE id=${scope.id} AND project_id=${projectId}
        AND kind='demo' AND deleted_at IS NULL FOR UPDATE`)[0];
      if (!row) throw new ApiError(404, 'This Demo is unavailable.');
      content = { id: scope.id, projectId, kind: 'demo', title: row.title as string };
    }
    const result = await readStoredProjectAnalytics(tx, projectId, query, content?.id);
    const receipt = content ? validateDemoAnalyticsSummary({ ...result, content }) : result;
    if (!receipt) throw new ApiError(503, 'Project analytics could not be loaded. Try again.');
    await assertCurrentSession(tx, auth); assertAnalyticsRequest(signal);
    return receipt;
  });
}

/** The caller holds current authority over the Project and any selected Content. */
export async function readStoredProjectAnalytics(tx: TransactionSQL, projectId: string,
  query: ProjectAnalyticsQuery, contentId?: string) {
    const selectedId = contentId ?? null;
    // Project writers use the same authority lock, keeping status/title scope
    // coherent while the database-clock snapshot and complete totals are read.
    const asOf = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date;
    const start = Date.parse(`${query.from}T00:00:00.000Z`), end = Date.parse(`${query.to}T00:00:00.000Z`) + DAY;
    const previous = start - (end - start);
    const result = (await tx`WITH eligible AS MATERIALIZED (
      SELECT 'document'::text AS kind,l.*,c.title AS content_title,p.published_at,
        CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked' WHEN l.expires_at<=${asOf} THEN 'expired' ELSE 'active' END AS status
      FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      JOIN document_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
      WHERE l.project_id=${projectId} AND c.kind='document' AND c.deleted_at IS NULL
        AND (${query.kind}='all' OR ${query.kind}='document') AND (${selectedId}::ulid IS NULL OR c.id=${selectedId})
      UNION ALL
      SELECT 'demo'::text AS kind,l.*,c.title AS content_title,p.published_at,
        CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked' WHEN l.expires_at<=${asOf} THEN 'expired' ELSE 'active' END AS status
      FROM demo_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      JOIN demo_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
      WHERE l.project_id=${projectId} AND c.kind='demo' AND c.deleted_at IS NULL
        AND (${query.kind}='all' OR ${query.kind}='demo') AND (${selectedId}::ulid IS NULL OR c.id=${selectedId})
    ), filtered AS MATERIALIZED (SELECT * FROM eligible WHERE ${query.status}='all' OR status=${query.status}),
    cohort AS (
      SELECT l.kind,v.id,v.link_id,v.opened_at,count(e.id) FILTER(WHERE e.kind='reached')>0 AS started,
        count(e.id) FILTER(WHERE e.kind='completed')>0 AS completed
      FROM filtered l JOIN document_link_visits v ON l.kind='document' AND v.link_id=l.id AND v.publication_id=l.publication_id
        AND v.content_id=l.content_id AND v.project_id=l.project_id
      LEFT JOIN document_link_events e ON e.visit_id=v.id AND e.link_id=v.link_id AND e.publication_id=v.publication_id
        AND e.content_id=v.content_id AND e.project_id=v.project_id
      WHERE v.opened_at>=to_timestamp(${previous / 1000}) AND v.opened_at<to_timestamp(${end / 1000})
      GROUP BY l.kind,v.id,v.link_id,v.opened_at
      UNION ALL
      SELECT l.kind,v.id,v.link_id,v.opened_at,count(e.id) FILTER(WHERE e.kind='reached')>0 AS started,
        count(e.id) FILTER(WHERE e.kind='completed')>0 AS completed
      FROM filtered l JOIN demo_link_visits v ON l.kind='demo' AND v.link_id=l.id AND v.publication_id=l.publication_id
        AND v.content_id=l.content_id AND v.project_id=l.project_id
      LEFT JOIN demo_link_events e ON e.visit_id=v.id AND e.link_id=v.link_id AND e.publication_id=v.publication_id
        AND e.content_id=v.content_id AND e.project_id=v.project_id
      WHERE v.opened_at>=to_timestamp(${previous / 1000}) AND v.opened_at<to_timestamp(${end / 1000})
      GROUP BY l.kind,v.id,v.link_id,v.opened_at
    ), measured AS MATERIALIZED (
      SELECT l.*,count(v.id) FILTER(WHERE v.opened_at>=to_timestamp(${start / 1000}))::float8 AS views,
        count(v.id) FILTER(WHERE v.opened_at>=to_timestamp(${start / 1000}) AND v.started)::float8 AS started,
        count(v.id) FILTER(WHERE v.opened_at>=to_timestamp(${start / 1000}) AND v.completed)::float8 AS completed,
        count(v.id) FILTER(WHERE v.opened_at<to_timestamp(${start / 1000}))::float8 AS previous_views
      FROM filtered l LEFT JOIN cohort v ON v.kind=l.kind AND v.link_id=l.id GROUP BY l.kind,l.id,l.project_id,l.content_id,l.publication_id,
        l.name,l.slug,l.organization_slug,l.project_slug,l.created_by,l.creator_name,l.created_at,l.expires_at,l.revoked_at,
        l.revision,l.create_audit_id,l.state_audit_id,l.content_title,l.published_at,l.status
    ), page AS MATERIALIZED (SELECT * FROM measured ORDER BY created_at DESC,id DESC LIMIT ${query.pageSize ?? 25} OFFSET ${(query.page - 1) * (query.pageSize ?? 25)}),
    daily AS (SELECT to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS date,count(*)::float8 AS views
      FROM cohort WHERE opened_at>=to_timestamp(${start / 1000}) GROUP BY date)
    SELECT (SELECT jsonb_build_object('totalLinks',count(*),'activeLinks',count(*) FILTER(WHERE status='active'),
        'linkedContents',count(DISTINCT content_id),'views',coalesce(sum(views),0),'started',coalesce(sum(started),0),
        'completed',coalesce(sum(completed),0),'previousViews',coalesce(sum(previous_views),0)) FROM measured) AS totals,
      (SELECT coalesce(jsonb_agg(daily ORDER BY date),'[]'::jsonb) FROM daily) AS daily,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('row',to_jsonb(page),'creation',to_jsonb(a),'revocation',r.audit,'state',to_jsonb(state),'previous',to_jsonb(previous))
        ORDER BY page.created_at DESC,page.id DESC),'[]'::jsonb) FROM page
        LEFT JOIN audit_events a ON a.id=page.create_audit_id AND a.project_id=page.project_id
        LEFT JOIN audit_events state ON state.id=page.state_audit_id AND state.project_id=page.project_id
        LEFT JOIN audit_events previous ON previous.id=CASE WHEN state.summary->>'previousStateAuditId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
          THEN (state.summary->>'previousStateAuditId')::ulid ELSE NULL END AND previous.project_id=page.project_id
        LEFT JOIN LATERAL (SELECT to_jsonb(event) AS audit FROM audit_events event WHERE event.target_id=page.id
          AND event.project_id=page.project_id AND event.operation=CASE WHEN page.kind='document'
            THEN 'content.document.link_revoked' ELSE 'content.demo.link_revoked' END LIMIT 1) r ON true) AS rows`)[0];
    const links = result.rows.map((entry: { row: PageRow; creation: DocumentLinkCreationAudit | null; revocation: DocumentLinkRevocationAudit | null; state: DocumentLinkCreationAudit | null; previous: DocumentLinkCreationAudit | null }) => {
      const row = entry.row;
      const validate = row.kind === 'document' ? validateStoredDocumentLinkRow : validateStoredDemoLinkRow;
      const link = validate({ id: row.content_id, projectId }, { ...row, projectId: row.project_id,
        contentId: row.content_id, publicationId: row.publication_id, organizationSlug: row.organization_slug,
        projectSlug: row.project_slug, creatorId: row.created_by, creatorName: row.creator_name,
        created_at: new Date(row.created_at), expires_at: row.expires_at ? new Date(row.expires_at) : null,
        revoked_at: row.revoked_at ? new Date(row.revoked_at) : null }, entry.creation ?? undefined, entry.revocation ?? undefined, entry.state ?? undefined, entry.previous ?? undefined);
      return { link, contentTitle: row.content_title, publishedAt: new Date(row.published_at).toISOString(),
        views: row.views, started: row.started, completed: row.completed, completionRate: row.started ? row.completed / row.started : null };
    });
    const dailyViews = Array.from({ length: (end - start) / DAY }, (_, index) => {
      const date = new Date(start + index * DAY).toISOString().slice(0, 10);
      return { date, views: Number(result.daily.find((row: { date: string }) => row.date === date)?.views ?? 0) };
    });
    const aggregate = { ...query, projectId, asOf: asOf.toISOString(), pageSize: query.pageSize ?? 25,
      ...result.totals, completionRate: result.totals.started ? result.totals.completed / result.totals.started : null, dailyViews, links };
    const receipt = validateProjectAnalytics(aggregate);
    if (!receipt) throw new ApiError(503, 'Project analytics could not be loaded. Try again.');
    return receipt;
}
