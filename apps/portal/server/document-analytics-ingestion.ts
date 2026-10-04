import type { SQL, TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import type { DocumentDraft, DocumentLinkAnalyticsEvent } from '@ossie/shared';
import { ApiError } from './core';
import { publicScope } from './public-document-links';
import { storedDocumentLink } from './document-links';
import { readStoredDocumentPublication } from './document-publications';
import { assertDocumentLinkActive, type DocumentLinkViewerScope } from './document-link-viewer';

export function documentAnalyticsSteps(draft: DocumentDraft) {
  return draft.sections.flatMap(section => section.blocks).filter(block => block.type === 'step')
    .map((step, index) => ({ id: step.id, title: step.title.trim() ? step.title : `Step ${index + 1}`, position: index + 1 }));
}
export function assertAnalyticsRequest(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The viewing event was interrupted.');
}
async function assertVisitActive(tx: TransactionSQL, scope: DocumentLinkViewerScope, id: string) {
  const row = (await tx`SELECT id FROM document_link_visits WHERE id=${id} AND link_id=${scope.linkId}
    AND project_id=${scope.projectId} AND content_id=${scope.id} AND publication_id=${scope.publicationId} AND expires_at>clock_timestamp()`)[0];
  if (!row) throw new ApiError(410, 'This viewing sequence has ended.');
}
export async function ingestDocumentAnalytics(db: SQL, path: { organizationSlug: string; projectSlug: string; linkSlug: string },
  event: DocumentLinkAnalyticsEvent, excluded: boolean, signal: AbortSignal) {
  await db.begin(async tx => {
    assertAnalyticsRequest(signal);
    const scope = await publicScope(tx, path.organizationSlug, path.projectSlug, path.linkSlug);
    await storedDocumentLink(tx, scope, scope.linkId);
    const copy = await readStoredDocumentPublication(tx, scope, scope.publicationId);
    const steps = documentAnalyticsSteps(copy.draft);
    const step = event.kind === 'reached' ? steps.find(step => step.id === event.stepId) : null;
    if (event.kind === 'reached' && !step) throw new ApiError(422, 'This viewing event is invalid.');
    if (excluded) { await assertDocumentLinkActive(tx, scope); assertAnalyticsRequest(signal); return; }
    // A digest has no identity across Links, and the independent random key is never stored.
    const digest = createHash('sha256').update(`ossie:document-link-visit:${scope.linkId}:${event.visitKey}`).digest('hex');
    let visit = (await tx`SELECT id::text FROM document_link_visits WHERE link_id=${scope.linkId} AND visit_digest=${digest}
      AND publication_id=${scope.publicationId} AND content_id=${scope.id} AND project_id=${scope.projectId} FOR UPDATE`)[0];
    if (visit) await assertVisitActive(tx, scope, visit.id);
    else {
      if (event.kind !== 'view') throw new ApiError(409, 'Open a viewing sequence before sending progress.');
      const now = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date;
      visit = (await tx`INSERT INTO document_link_visits(project_id,content_id,link_id,publication_id,visit_digest,opened_at,expires_at)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${digest},${now},${now}::timestamptz+interval '30 minutes') RETURNING id::text`)[0];
    }
    if (event.kind === 'reached' && step) {
      await tx`INSERT INTO document_link_events(project_id,content_id,link_id,publication_id,visit_id,kind,step_id,position)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${visit.id},'reached',${step.id},${step.position})
        ON CONFLICT(visit_id,kind,step_id) DO NOTHING`;
      if (step.position === steps.length) await tx`INSERT INTO document_link_events(project_id,content_id,link_id,publication_id,visit_id,kind,step_id,position)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${visit.id},'completed',${step.id},${step.position})
        ON CONFLICT(visit_id,kind,step_id) DO NOTHING`;
    }
    // A lock wait or event persistence can outlast either fixed visit or Link expiry.
    await assertVisitActive(tx, scope, visit.id);
    await assertDocumentLinkActive(tx, scope);
    assertAnalyticsRequest(signal);
  });
}
