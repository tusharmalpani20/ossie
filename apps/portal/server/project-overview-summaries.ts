import type { TransactionSQL } from 'bun';

export type ProjectCollectionSummary = {
  documents: number; demos: number; sharedGuides: number; lastContentUpdatedAt: string | null;
};

/** Only enrich the already authorized, paginated Project IDs selected by the caller. */
export async function projectCollectionSummaries(tx: TransactionSQL, organizationId: string, ids: string[]) {
  if (!ids.length) return new Map<string, ProjectCollectionSummary>();
  const slots = ids.map((_, index) => `$${index + 2}::ulid`).join(',');
  const rows = await tx.unsafe(`WITH active_content AS MATERIALIZED (
    SELECT c.id,c.project_id,c.kind,c.updated_at FROM contents c JOIN projects p ON p.id=c.project_id
    WHERE c.organization_id=$1::ulid AND p.organization_id=$1::ulid AND p.deleted_at IS NULL AND c.deleted_at IS NULL
      AND c.project_id IN (${slots})
  ), content_counts AS (
    SELECT project_id,count(*) FILTER(WHERE kind='document')::int AS documents,
      count(*) FILTER(WHERE kind='demo')::int AS demos,max(updated_at) AS updated_at
    FROM active_content GROUP BY project_id
  ), shared AS (
    SELECT c.project_id,count(*)::int AS guides FROM active_content c WHERE
      (c.kind='document' AND EXISTS(SELECT 1 FROM document_links l JOIN document_publications p
        ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
        WHERE l.content_id=c.id AND l.project_id=c.project_id AND l.revoked_at IS NULL
          AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())))
      OR (c.kind='demo' AND EXISTS(SELECT 1 FROM demo_links l JOIN demo_publications p
        ON p.id=l.publication_id AND p.content_id=l.content_id AND p.project_id=l.project_id
        WHERE l.content_id=c.id AND l.project_id=c.project_id AND l.revoked_at IS NULL
          AND (l.expires_at IS NULL OR l.expires_at>clock_timestamp())))
    GROUP BY c.project_id
  ) SELECT p.id::text,coalesce(c.documents,0)::int AS documents,coalesce(c.demos,0)::int AS demos,
    coalesce(s.guides,0)::int AS "sharedGuides",c.updated_at AS "lastContentUpdatedAt"
    FROM projects p LEFT JOIN content_counts c ON c.project_id=p.id LEFT JOIN shared s ON s.project_id=p.id
    WHERE p.organization_id=$1::ulid AND p.deleted_at IS NULL AND p.id IN (${slots})`, [organizationId,...ids]);
  return new Map(rows.map((row: { id: string; documents: number; demos: number; sharedGuides: number; lastContentUpdatedAt: Date | string | null }) => [row.id, {
    documents: row.documents, demos: row.demos, sharedGuides: row.sharedGuides,
    lastContentUpdatedAt: row.lastContentUpdatedAt ? new Date(row.lastContentUpdatedAt).toISOString() : null,
  }]));
}
