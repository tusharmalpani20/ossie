import { expect, test } from 'bun:test';
import { DRAFT_MAX_ACTIONS } from '@ossie/shared';
import { DocumentLinkAnalyticsController } from './document-link-analytics-controller';
const contentId = '01M42KX1W0NAFZ9ESV645KZS2X', projectId = '01M42KX1QWGDZ4426A3XNFS4BW', linkId = '01M42KX1YAJFA2YDJ5KA94KB7Y';
const range = { from: '2026-10-01', to: '2026-10-01' };
const receipt = { link: { id: linkId, contentId, projectId, publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'document', name: 'Help article', slug: 'help-article', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'help-article' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 }, ...range, views: 0, started: 0, completed: 0, completionRate: null, previousViews: 0, dailyViews: [{ date: range.from, views: 0 }], steps: [] };
const json = (value: unknown) => Response.json(value);
test('private analytics rejects forged scope and date receipts without presenting them as zero', async () => {
  for (const bad of [{ ...receipt, link: { ...receipt.link, contentId: linkId } }, { ...receipt, link: { ...receipt.link, projectId: linkId } }, { ...receipt, link: { ...receipt.link, id: contentId } }, { ...receipt, from: '2026-09-30' }]) {
    const controller = new DocumentLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => json(bad));
    await controller.load(range); expect(controller.view.data).toBeNull(); expect(controller.view.verified).toBe(false); expect(controller.view.error).not.toBe('');
  }
});
test('transient retry preserves context, validates dates before fetching, and denied clears it', async () => {
  let calls = 0, denied = 0;
  const controller = new DocumentLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => denied++, async () => { calls++; return calls === 1 || calls === 3 ? json(receipt) : new Response(null, { status: calls === 2 ? 503 : 404 }); });
  await controller.load(range); expect(controller.view.verified).toBe(true);
  await controller.load({ from: 'wrong', to: range.to }); expect(calls).toBe(1);
  await controller.load(range); expect(controller.view.data?.link.name).toBe('Help article'); expect(controller.view.verified).toBe(false);
  await controller.load(range); expect(controller.view.verified).toBe(true);
  await controller.load(range); expect(controller.view.data).toBeNull(); expect(controller.view.denied).toBe(true); expect(denied).toBe(1);
  await controller.load(range); expect(calls).toBe(4);
});
test('superseded and disposed responses cannot restore private context or call access loss', async () => {
  const pending: ((response: Response) => void)[] = []; let denied = 0;
  const controller = new DocumentLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => denied++, () => new Promise(resolve => pending.push(resolve)));
  const old = controller.load(range), next = controller.load(range);
  pending[1](json(receipt)); await next; pending[0](new Response(null, { status: 404 })); await old;
  expect(controller.view.verified).toBe(true); expect(denied).toBe(0);
  const last = controller.load(range); controller.dispose(); pending[2](new Response(null, { status: 401 })); await last; expect(denied).toBe(0);
});
test('oversized private response is cancelled and cannot become a verified metric receipt', async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1)); }, cancel() { cancelled = true; } });
  const controller = new DocumentLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => new Response(stream));
  await controller.load(range); expect(cancelled).toBe(true); expect(controller.view.verified).toBe(false); expect(controller.view.data).toBeNull();
});

test('a valid maximum-size Step receipt fits the bounded private transport', async () => {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const large = { ...receipt, steps: Array.from({ length: DRAFT_MAX_ACTIONS }, (_, index) => {
    let suffix = '', remaining = index;
    for (let digit = 0; digit < 4; digit++) { suffix = alphabet[remaining % 32] + suffix; remaining = Math.floor(remaining / 32); }
    return { id: '01M42KX1W0NAFZ9ESV645K' + suffix, title: '\u0001'.repeat(1000), position: index + 1, reached: 0 };
  }) };
  expect(new TextEncoder().encode(JSON.stringify(large)).length).toBeGreaterThan(512 * 1024);
  const controller = new DocumentLinkAnalyticsController(contentId, projectId, linkId, () => {}, () => {}, async () => json(large));
  await controller.load(range); expect(controller.view.verified).toBe(true); expect(controller.view.data?.steps.length).toBe(DRAFT_MAX_ACTIONS);
});
