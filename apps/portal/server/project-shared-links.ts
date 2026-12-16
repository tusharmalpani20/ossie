import type { SQL } from 'bun';
import {
  canManageProjectContent, validateProjectSharedLinks, type ProjectSharedLinksQuery,
} from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import {
  validateStoredDocumentLinkRow, type StoredDocumentLinkRow,
  type DocumentLinkCreationAudit,
} from './document-links';
import { validateStoredDemoLinkRow } from './demo-links';

type PageRow = {
  kind: 'document' | 'demo'; id: string; project_id: string; content_id: string; publication_id: string;
  name: string; slug: string; organization_slug: string; project_slug: string; created_by: string;
  creator_name: string; created_at: string; expires_at: string | null; revoked_at: string | null;
  revision: number; create_audit_id: string; state_audit_id: string;
  content_title: string; published_at: string; views: number;
};
type PageEntry = {
  row: PageRow;
  creation: DocumentLinkCreationAudit | null;
  revocation: DocumentLinkCreationAudit | null;
  state: DocumentLinkCreationAudit | null;
  previous: DocumentLinkCreationAudit | null;
};
const unavailable = () => new ApiError(503, 'Shared Links could not be loaded. Try again.');
export function assertSharedLinksRequest(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The Shared Links request was interrupted.');
}

/** Lists private metadata only; existing exact-copy/write paths retain their own authority gates. */
export function readProjectSharedLinks(db: SQL, auth: Session, projectId: string,
  query: ProjectSharedLinksQuery, publicBaseUrl: string, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertSharedLinksRequest(signal);
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
      throw new ApiError(401, 'Sign in to continue.');
    const project = await projectAccess(tx, auth, projectId);
    assertSharedLinksRequest(signal);
    const asOf = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date;
    // One statement keeps whole-collection counts, filtered count, page and visits
    // coherent. Explicit columns prevent either kind's future schema from changing UNION shape.
    const result = (await tx`WITH eligible AS MATERIALIZED (
      SELECT 'document'::text AS kind,l.id,l.project_id,l.content_id,l.publication_id,l.name,l.slug,
        l.organization_slug,l.project_slug,l.created_by,l.creator_name,l.created_at,l.expires_at,l.revoked_at,
        l.revision,l.create_audit_id,l.state_audit_id,c.title AS content_title,p.published_at,
        CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked' WHEN l.expires_at<=${asOf} THEN 'expired' ELSE 'active' END AS status
      FROM document_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      JOIN document_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
      WHERE l.project_id=${projectId} AND c.organization_id=${project.organizationId} AND c.kind='document' AND c.deleted_at IS NULL
      UNION ALL
      SELECT 'demo'::text AS kind,l.id,l.project_id,l.content_id,l.publication_id,l.name,l.slug,
        l.organization_slug,l.project_slug,l.created_by,l.creator_name,l.created_at,l.expires_at,l.revoked_at,
        l.revision,l.create_audit_id,l.state_audit_id,c.title AS content_title,p.published_at,
        CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked' WHEN l.expires_at<=${asOf} THEN 'expired' ELSE 'active' END AS status
      FROM demo_links l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      JOIN demo_publications p ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
      WHERE l.project_id=${projectId} AND c.organization_id=${project.organizationId} AND c.kind='demo' AND c.deleted_at IS NULL
    ), filtered AS MATERIALIZED (
      SELECT * FROM eligible WHERE (${query.kind}='all' OR kind=${query.kind})
        AND (${query.status}='all' OR status=${query.status})
        AND (position(lower(${query.q}) in lower(name))>0 OR position(lower(${query.q}) in lower(content_title))>0)
    ), page AS MATERIALIZED (
      SELECT * FROM filtered ORDER BY
        CASE WHEN ${query.sort}='newest' THEN date_trunc('milliseconds',created_at) END DESC,
        CASE WHEN ${query.sort}='oldest' THEN date_trunc('milliseconds',created_at) END ASC,
        CASE WHEN ${query.sort}='newest' THEN id END DESC, CASE WHEN ${query.sort}='oldest' THEN id END ASC,
        CASE WHEN ${query.sort}='newest' THEN kind END DESC, CASE WHEN ${query.sort}='oldest' THEN kind END ASC
      LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}
    ), visits AS (
      SELECT l.kind,l.id,count(v.id)::float8 AS views FROM page l
      JOIN document_link_visits v ON l.kind='document' AND v.link_id=l.id AND v.publication_id=l.publication_id
        AND v.content_id=l.content_id AND v.project_id=l.project_id AND v.opened_at<=${asOf}
      GROUP BY l.kind,l.id
      UNION ALL
      SELECT l.kind,l.id,count(v.id)::float8 AS views FROM page l
      JOIN demo_link_visits v ON l.kind='demo' AND v.link_id=l.id AND v.publication_id=l.publication_id
        AND v.content_id=l.content_id AND v.project_id=l.project_id AND v.opened_at<=${asOf}
      GROUP BY l.kind,l.id
    ) SELECT
      (SELECT count(*)::float8 FROM filtered) AS total,
      (SELECT jsonb_build_object('total',count(*),'active',count(*) FILTER(WHERE status='active'),
        'expired',count(*) FILTER(WHERE status='expired'),'revoked',count(*) FILTER(WHERE status='revoked')) FROM eligible) AS counts,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('row',to_jsonb(page)||jsonb_build_object('views',coalesce(v.views,0)),
        'creation',to_jsonb(a),'revocation',r.audit,'state',to_jsonb(state),'previous',to_jsonb(previous)) ORDER BY
        CASE WHEN ${query.sort}='newest' THEN date_trunc('milliseconds',page.created_at) END DESC,
        CASE WHEN ${query.sort}='oldest' THEN date_trunc('milliseconds',page.created_at) END ASC,
        CASE WHEN ${query.sort}='newest' THEN page.id END DESC, CASE WHEN ${query.sort}='oldest' THEN page.id END ASC,
        CASE WHEN ${query.sort}='newest' THEN page.kind END DESC, CASE WHEN ${query.sort}='oldest' THEN page.kind END ASC),'[]'::jsonb)
      FROM page LEFT JOIN visits v ON v.kind=page.kind AND v.id=page.id
      LEFT JOIN audit_events a ON a.id=page.create_audit_id AND a.project_id=page.project_id
      LEFT JOIN audit_events state ON state.id=page.state_audit_id AND state.project_id=page.project_id
      LEFT JOIN audit_events previous ON previous.id=CASE WHEN state.summary->>'previousStateAuditId' ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
        THEN (state.summary->>'previousStateAuditId')::ulid ELSE NULL END AND previous.project_id=page.project_id
      LEFT JOIN LATERAL (SELECT to_jsonb(event) AS audit FROM audit_events event WHERE event.target_id=page.id
        AND event.project_id=page.project_id AND event.operation=CASE WHEN page.kind='document'
          THEN 'content.document.link_revoked' ELSE 'content.demo.link_revoked' END LIMIT 1) r ON true) AS items`)[0];
    const items = (result.items as PageEntry[]).map(entry => {
      const row = entry.row;
      const stored: StoredDocumentLinkRow = {
        id: row.id, projectId: row.project_id, contentId: row.content_id, publicationId: row.publication_id,
        name: row.name, slug: row.slug, organizationSlug: row.organization_slug, projectSlug: row.project_slug,
        creatorId: row.created_by, creatorName: row.creator_name, created_at: new Date(row.created_at),
        expires_at: row.expires_at ? new Date(row.expires_at) : null,
        revoked_at: row.revoked_at ? new Date(row.revoked_at) : null,
        revision: row.revision, create_audit_id: row.create_audit_id, state_audit_id: row.state_audit_id,
      };
      const validate = row.kind === 'document' ? validateStoredDocumentLinkRow : validateStoredDemoLinkRow;
      try {
        return { link: validate({ id: row.content_id, projectId }, stored,
          entry.creation ?? undefined, entry.revocation ?? undefined, entry.state ?? undefined, entry.previous ?? undefined),
          contentTitle: row.content_title, publishedAt: new Date(row.published_at).toISOString(), views: row.views };
      } catch { throw unavailable(); }
    });
    const receipt = validateProjectSharedLinks({ projectId, canManage: canManageProjectContent(project.role),
      publicBaseUrl, asOf: asOf.toISOString(), ...query, total: result.total, counts: result.counts, items });
    if (!receipt) throw unavailable();
    await assertCurrentSession(tx, auth);
    assertSharedLinksRequest(signal);
    return receipt;
  });
}
