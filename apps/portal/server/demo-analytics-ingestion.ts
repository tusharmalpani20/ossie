import type { SQL, TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import type { DemoDraft, DemoLinkAnalyticsEvent } from '@ossie/shared';
import { ApiError } from './core';
import { publicDemoScope, publicLinkKind, assertPublicLinkRequest } from './public-links';
import { storedDemoLink } from './demo-links';
import { readStoredDemoPublication } from './demo-publications';
import { assertDemoLinkActive, type DemoLinkViewerScope } from './demo-link-viewer';

export function demoAnalyticsScreens(draft: DemoDraft) {
  return draft.chapters.flatMap(chapter => chapter.screens).map((screen, index) => ({ screen, position: index + 1 }));
}
async function assertVisitActive(tx: TransactionSQL, scope: DemoLinkViewerScope, id: string) {
  const row = (await tx`SELECT id FROM demo_link_visits WHERE id=${id} AND link_id=${scope.linkId}
    AND project_id=${scope.projectId} AND content_id=${scope.id} AND publication_id=${scope.publicationId} AND expires_at>clock_timestamp()`)[0];
  if (!row) throw new ApiError(410, 'This viewing sequence has ended.');
}

/** Link locks serialize duplicate deliveries; the visit's deadline never renews. */
export async function ingestDemoAnalytics(db: SQL, path: { organizationSlug: string; projectSlug: string; linkSlug: string },
  event: DemoLinkAnalyticsEvent, excluded: boolean, signal: AbortSignal) {
  await db.begin(async tx => {
    assertPublicLinkRequest(signal);
    if (await publicLinkKind(tx, path.organizationSlug, path.projectSlug, path.linkSlug) !== 'demo')
      throw new ApiError(404, 'This Link is unavailable.');
    const scope = await publicDemoScope(tx, path.organizationSlug, path.projectSlug, path.linkSlug);
    assertPublicLinkRequest(signal);
    await storedDemoLink(tx, scope, scope.linkId);
    const copy = await readStoredDemoPublication(tx, scope, scope.publicationId);
    const screens = demoAnalyticsScreens(copy.draft);
    const target = event.kind === 'view' ? null : screens.find(item => item.screen.id === event.screenId);
    if (event.kind !== 'view' && !target) throw new ApiError(422, 'This viewing event is invalid.');
    if (event.kind === 'finish' && !target!.screen.overlays.some(guide => (guide.type === 'guide' || guide.type === 'cta') && guide.id === event.guideId && guide.destination.type === 'finish'))
      throw new ApiError(422, 'This viewing event is invalid.');
    if (excluded) { await assertDemoLinkActive(tx, scope); assertPublicLinkRequest(signal); return; }
    // No raw key or identity shared across content kinds or Links is retained.
    const digest = createHash('sha256').update(`ossie:demo-link-visit:${scope.linkId}:${event.visitKey}`).digest('hex');
    let visit = (await tx`SELECT id::text FROM demo_link_visits WHERE link_id=${scope.linkId} AND visit_digest=${digest}
      AND publication_id=${scope.publicationId} AND content_id=${scope.id} AND project_id=${scope.projectId} FOR UPDATE`)[0];
    if (visit) await assertVisitActive(tx, scope, visit.id);
    else {
      if (event.kind !== 'view') throw new ApiError(409, 'Open a viewing sequence before sending progress.');
      const now = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date;
      visit = (await tx`INSERT INTO demo_link_visits(project_id,content_id,link_id,publication_id,visit_digest,opened_at,expires_at)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${digest},${now},${now}::timestamptz+interval '30 minutes') RETURNING id::text`)[0];
    }
    assertPublicLinkRequest(signal);
    if (event.kind === 'reached' && target) {
      await tx`INSERT INTO demo_link_events(project_id,content_id,link_id,publication_id,visit_id,kind,screen_id,position)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${visit.id},'reached',${target.screen.id},${target.position})
        ON CONFLICT(visit_id,kind,screen_id) DO NOTHING`;
    }
    if (event.kind === 'finish' && target) {
      const reached = (await tx`SELECT id FROM demo_link_events WHERE visit_id=${visit.id} AND link_id=${scope.linkId}
        AND publication_id=${scope.publicationId} AND content_id=${scope.id} AND project_id=${scope.projectId}
        AND kind='reached' AND screen_id=${target.screen.id}`)[0];
      if (!reached) throw new ApiError(409, 'Reach this Screen before finishing its viewing sequence.');
      // Different valid Finish Guides still complete this fixed visit at most once.
      await tx`INSERT INTO demo_link_events(project_id,content_id,link_id,publication_id,visit_id,kind,screen_id,guide_id,position)
        VALUES(${scope.projectId},${scope.id},${scope.linkId},${scope.publicationId},${visit.id},'completed',${target.screen.id},${event.guideId},${target.position})
        ON CONFLICT DO NOTHING`;
    }
    await assertVisitActive(tx, scope, visit.id);
    await assertDemoLinkActive(tx, scope);
    assertPublicLinkRequest(signal);
  });
}
