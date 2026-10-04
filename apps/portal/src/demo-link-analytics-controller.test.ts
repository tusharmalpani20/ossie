import { expect, test } from 'bun:test';
import type { DemoLinkAnalytics } from '@ossie/shared';
import { DemoLinkAnalyticsController } from './demo-link-analytics-controller';
const contentId = '01M42KX1W0NAFZ9ESV645KZS2X', projectId = '01M42KX1QWGDZ4426A3XNFS4BW', linkId = '01M42KX1YAJFA2YDJ5KA94KB7Y';
const range = { from: '2026-10-01', to: '2026-10-01' };
const receipt: DemoLinkAnalytics = { publication: { id: '01M42KX1YAJFA2YDJ5KA94KB70', contentId, projectId, kind: 'demo', title: 'Saved reference walkthrough', summary: 'Review the references', publishedAt: '2026-10-01T00:00:00.000Z', publishedBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, source: { generation: 1, revision: 2, draftDigest: 'a'.repeat(64) }, chapterCount: 1, screenCount: 2, overlayCount: 2, mediaCount: 2 }, link: { id: linkId, contentId, projectId, publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'demo', name: 'Reference walkthrough', slug: 'reference-walkthrough', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'reference-walkthrough' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 }, ...range, views: 4, started: 4, completed: 2, completionRate: 0.5, previousViews: 0, dailyViews: [{ date: range.from, views: 4 }], screens: [{ id: contentId, title: 'First reference', position: 1, reached: 4 }, { id: projectId, title: 'Optional reference', position: 2, reached: 0 }] };
const json = (value: unknown) => Response.json(value);

test('Demo controller accepts early Finish without final reach', async () => {
  const controller = new DemoLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => json(receipt));
  await controller.load(range); expect(controller.view.verified).toBe(true); expect(controller.view.data).toEqual(receipt);
});

test('Demo controller refuses an otherwise valid Document receipt without kind rewriting', async () => {
  const { screens, publication, ...rest } = receipt;
  const document = { ...rest, link: { ...receipt.link, kind: 'document' }, steps: screens.map((screen, i) => ({ ...screen, reached: i === 0 ? 4 : 2 })) };
  const wrong = new DemoLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => json(document));
  await wrong.load(range); expect(wrong.view.verified).toBe(false); expect(wrong.view.data).toBeNull();
});

test('Demo controller rejects forged scope and dates while retaining a confirmed copy on retry failure', async () => {
  for (const bad of [{ ...receipt, publication: { ...receipt.publication, id: contentId } }, { ...receipt, publication: { ...receipt.publication, kind: 'document' } }, { ...receipt, link: { ...receipt.link, contentId: linkId } }, { ...receipt, link: { ...receipt.link, projectId: linkId } }, { ...receipt, link: { ...receipt.link, id: contentId } }, { ...receipt, from: '2026-09-30' }]) {
    let calls = 0;
    const controller = new DemoLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => json(++calls === 1 ? receipt : bad));
    await controller.load(range); await controller.load(range);
    expect(controller.view.data).toEqual(receipt); expect(controller.view.verified).toBe(false); expect(controller.view.error).not.toBe('');
    await controller.load({ from: 'wrong', to: range.to }); expect(calls).toBe(2);
  }
});

test('known authority denial clears private Demo context before a stalled error body can block it', async () => {
  for (const status of [401, 403, 404]) {
    let calls = 0, denied = 0, cancelled = false;
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); }, cancel() { cancelled = true; } });
    const controller = new DemoLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => denied++, async () => ++calls === 1 ? json(receipt) : new Response(body, { status }));
    await controller.load(range); await controller.load(range);
    expect(controller.view.data).toBeNull(); expect(controller.view.denied).toBe(true); expect(controller.view.loading).toBe(false); expect(denied).toBe(1); expect(cancelled).toBe(true);
    await controller.load(range); expect(calls).toBe(2);
  }
});

test('superseded or disposed Demo responses cannot restore metrics or report an obsolete denial', async () => {
  const pending: ((response: Response) => void)[] = []; let denied = 0;
  const controller = new DemoLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => denied++, () => new Promise(resolve => pending.push(resolve)));
  const old = controller.load(range), current = controller.load(range);
  pending[1]!(json(receipt)); await current; pending[0]!(new Response(null, { status: 404 })); await old;
  expect(controller.view.verified).toBe(true); expect(denied).toBe(0);
  const last = controller.load(range); controller.dispose(); pending[2]!(json({ ...receipt, views: 8 })); await last;
  expect(controller.view.data).toEqual(receipt); expect(denied).toBe(0);
});
