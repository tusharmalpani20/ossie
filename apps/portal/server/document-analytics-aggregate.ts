import type { SQL, TransactionSQL } from 'bun';
import { validateDocumentLinkAnalytics, type DocumentLinkAnalyticsDateRange } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { storedDocumentLink } from './document-links';
import { readStoredDocumentPublication } from './document-publications';
import { assertAnalyticsRequest, documentAnalyticsSteps } from './document-analytics-ingestion';

const unavailable = () => new ApiError(404, 'This Document is unavailable.');
const DAY = 86400000;
export async function readDocumentLinkAnalytics(db: SQL, auth: Session, id: string, linkId: string,
  range: DocumentLinkAnalyticsDateRange, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertAnalyticsRequest(signal);
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
    const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
    if (!target) throw unavailable();
    const project = await projectAccess(tx, auth, target.project_id);
    const content = (await tx`SELECT id::text,project_id::text AS "projectId" FROM contents WHERE id=${id} AND project_id=${project.id}
      AND kind='document' AND deleted_at IS NULL FOR UPDATE`)[0];
    if (!content) throw unavailable();
    const result = await readStoredDocumentLinkAnalytics(tx, { id, projectId: content.projectId as string }, linkId, range);
    await assertCurrentSession(tx, auth); assertAnalyticsRequest(signal);
    return result;
  });
}

/** The caller holds current authority over the Project and Content. */
export async function readStoredDocumentLinkAnalytics(tx: TransactionSQL, scope: { id: string; projectId: string }, linkId: string,
  range: DocumentLinkAnalyticsDateRange) {
    const { id } = scope;
    // Historical analytics remain readable after Link expiry/revocation; private
    // Project/session authority still applies, unlike the public active-Link gate.
    const link = await storedDocumentLink(tx, scope, linkId);
    const copy = await readStoredDocumentPublication(tx, scope, link.publicationId), sourceSteps = documentAnalyticsSteps(copy.draft);
    const start = Date.parse(`${range.from}T00:00:00.000Z`), end = Date.parse(`${range.to}T00:00:00.000Z`) + DAY;
    const previous = start - (end - start);
    const counts = (await tx`WITH cohort AS (
      SELECT v.id,COALESCE(max(e.position) FILTER(WHERE e.kind='reached'),0) AS furthest,
        count(e.id) FILTER(WHERE e.kind='completed')>0 AS completed
      FROM document_link_visits v LEFT JOIN document_link_events e ON e.visit_id=v.id AND e.link_id=v.link_id
        AND e.publication_id=v.publication_id AND e.content_id=v.content_id AND e.project_id=v.project_id
      WHERE v.project_id=${scope.projectId} AND v.content_id=${id} AND v.link_id=${linkId} AND v.publication_id=${link.publicationId}
        AND v.opened_at>=to_timestamp(${start / 1000}) AND v.opened_at<to_timestamp(${end / 1000}) GROUP BY v.id)
      SELECT count(*)::float8 AS views,count(*) FILTER(WHERE furthest>0)::float8 AS started,
        count(*) FILTER(WHERE completed)::float8 AS completed FROM cohort`)[0];
    const previousViews = (await tx`SELECT count(*)::float8 AS count FROM document_link_visits WHERE project_id=${scope.projectId}
      AND content_id=${id} AND link_id=${linkId} AND publication_id=${link.publicationId}
      AND opened_at>=to_timestamp(${previous / 1000}) AND opened_at<to_timestamp(${start / 1000})`)[0].count as number;
    const daily = await tx`SELECT to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS date,count(*)::float8 AS views
      FROM document_link_visits WHERE project_id=${scope.projectId} AND content_id=${id} AND link_id=${linkId} AND publication_id=${link.publicationId}
      AND opened_at>=to_timestamp(${start / 1000}) AND opened_at<to_timestamp(${end / 1000}) GROUP BY date ORDER BY date`;
    const furthest = await tx`SELECT e.position,count(*)::float8 AS count FROM (
      SELECT v.id,max(e.position) AS position FROM document_link_visits v JOIN document_link_events e ON e.visit_id=v.id
      AND e.link_id=v.link_id AND e.publication_id=v.publication_id AND e.content_id=v.content_id AND e.project_id=v.project_id AND e.kind='reached'
      WHERE v.project_id=${scope.projectId} AND v.content_id=${id} AND v.link_id=${linkId} AND v.publication_id=${link.publicationId}
      AND v.opened_at>=to_timestamp(${start / 1000}) AND v.opened_at<to_timestamp(${end / 1000}) GROUP BY v.id) e GROUP BY e.position`;
    const dailyViews = Array.from({ length: (end - start) / DAY }, (_, index) => {
      const date = new Date(start + index * DAY).toISOString().slice(0, 10);
      return { date, views: Number(daily.find((row: { date: string }) => row.date === date)?.views ?? 0) };
    });
    const steps = sourceSteps.map(step => ({ ...step, reached: furthest.reduce((count: number, row: { position: number; count: number }) => count + (row.position >= step.position ? row.count : 0), 0) }));
    const result = validateDocumentLinkAnalytics({ link, ...range, views: counts.views, started: counts.started, completed: counts.completed,
      completionRate: counts.started ? counts.completed / counts.started : null, previousViews, dailyViews, steps });
    if (!result) throw new ApiError(503, 'Analytics could not be loaded. Try again.');
    return result;
}
