import { expect, test } from 'bun:test';
import type { ProjectDocumentAnalyticsQuery, ProjectDocumentAnalytics, DocumentAnalyticsSummary } from '@ossie/shared';
import { ProjectDocumentAnalyticsController } from './project-document-analytics-controller';

const projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const query: ProjectDocumentAnalyticsQuery = { from: '2026-10-01', to: '2026-10-01', status: 'all', page: 1 };
const receipt: ProjectDocumentAnalytics = {
  ...query, projectId, asOf: '2026-10-04T00:00:00.000Z', pageSize: 25,
  totalLinks: 1, activeLinks: 1, linkedDocuments: 1, views: 4, started: 2, completed: 1,
  completionRate: .5, previousViews: 0, dailyViews: [{ date: query.from, views: 4 }],
  links: [{
    link: { id: '01M42KX1YAJFA2YDJ5KA94KB7Y', contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId,
      publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'document', name: 'Help article', slug: 'help-article',
      path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'help-article' },
      createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' },
      expiresAt: null, revokedAt: null, revision: 1 },
    documentTitle: 'Current Document title', publishedAt: '2026-09-30T00:00:00.000Z',
    views: 4, started: 2, completed: 1, completionRate: .5,
  }],
};
const json = (value: unknown) => Response.json(value);
const contentId = receipt.links[0]!.link.contentId;
const summary: DocumentAnalyticsSummary = {
  ...receipt,
  content: { id: contentId, projectId, kind: 'document', title: 'Current Document title' },
};

test('Document scope uses the selected Document endpoint and rejects Project-only receipts', async () => {
  let requested = '';
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async path => {
    requested = String(path);
    return json(receipt);
  }, contentId);
  await controller.load(query);
  expect(new URL(requested, 'http://localhost').pathname).toBe(`/api/contents/${contentId}/analytics`);
  expect(controller.view.data).toBeNull();
  expect(controller.view.verified).toBe(false);
});

test('Document receipts require exact selected identity, Project, kind and current row title', async () => {
  const values = [
    { ...summary, content: { ...summary.content, id: projectId }, links: [] , totalLinks: 0,
      activeLinks: 0, linkedDocuments: 0, views: 0, started: 0, completed: 0, completionRate: null,
      dailyViews: [{ date: query.from, views: 0 }] },
    { ...summary, content: { ...summary.content, projectId: contentId } },
    { ...summary, content: { ...summary.content, kind: 'demo' } },
    { ...summary, content: { ...summary.content, title: 'Foreign title' } },
    { ...summary, links: summary.links.map(row => ({ ...row, link: { ...row.link, contentId: projectId } })) },
  ];
  for (const value of values) {
    const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => json(value), contentId);
    await controller.load(query);
    expect(controller.view.data).toBeNull();
    expect(controller.view.error).not.toBe('');
  }
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => json(summary), contentId);
  await controller.load(query);
  expect(controller.view.data).toEqual(summary);
  expect(controller.view.verified).toBe(true);
  const project = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => json(summary));
  await project.load(query);
  expect(project.view.data).toBeNull();
});

test('changing Document scope disposes its pending title and cannot deny the new scope', async () => {
  let finish!: (response: Response) => void;
  let lost = 0;
  const old = new ProjectDocumentAnalyticsController(projectId, () => {}, () => lost++,
    () => new Promise(resolve => { finish = resolve; }), contentId);
  const pending = old.load(query);
  old.dispose();
  const nextId = receipt.links[0]!.link.id;
  const nextSummary = {
    ...summary, content: { ...summary.content, id: nextId, title: 'Next Document' },
    links: summary.links.map(row => ({ ...row, documentTitle: 'Next Document', link: { ...row.link, contentId: nextId } })),
  };
  const next = new ProjectDocumentAnalyticsController(projectId, () => {}, () => lost++, async () => json(nextSummary), nextId);
  await next.load(query);
  finish(new Response(null, { status: 404 }));
  await pending;
  expect(old.view.data).toBeNull();
  expect(next.view.data).toEqual(nextSummary);
  expect(lost).toBe(0);
});

test('Project receipts bind project/date/status/page and reject malformed metrics', async () => {
  const bad = [
    { ...receipt, projectId: receipt.links[0]!.link.id },
    { ...receipt, from: '2026-09-30' },
    { ...receipt, status: 'active' },
    { ...receipt, page: 2, links: [] },
    { ...receipt, views: 5 },
    { ...receipt, links: receipt.links.map(row => ({ ...row, link: { ...row.link, projectId: row.link.id } })) },
  ];
  for (const value of bad) {
    const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => json(value));
    await controller.load(query);
    expect(controller.view.data).toBeNull();
    expect(controller.view.error).not.toBe('');
    expect(controller.view.verified).toBe(false);
  }
});

test('same-report refresh retains rows while pending and clears them on failure for exact retry', async () => {
  let finish!: (response: Response) => void;
  const paths: string[] = [];
  const selected = { ...query, status: 'active' as const };
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async (path) => {
    paths.push(String(path));
    return paths.length === 2 ? new Promise(resolve => { finish = resolve; }) : json({ ...receipt, ...selected });
  });
  await controller.load(selected);
  expect(controller.view.data?.links[0]?.documentTitle).toBe('Current Document title');
  const pending = controller.load(selected);
  expect(controller.view.loading).toBe(true);
  expect(controller.view.data).toEqual({ ...receipt, ...selected });
  finish(new Response(null, { status: 503 })); await pending;
  expect(controller.view.data).toBeNull();
  expect(controller.view.query).toEqual(selected);
  await controller.load();
  expect(controller.view.verified).toBe(true);
  expect(paths[1]).toBe(paths[2]);
  expect([...new URL(paths[2]!, 'http://localhost').searchParams.entries()]).toEqual([
    ['from', selected.from], ['to', selected.to], ['status', 'active'], ['page', '1'],
  ]);
  await controller.load({ ...selected, page: 0 });
  expect(paths).toHaveLength(3);
});

test('current permission loss clears private context and cannot be retried', async () => {
  for (const status of [401, 403, 404]) {
    let calls = 0, lost = 0;
    const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => lost++, async () => ++calls === 1 ? json(receipt) : new Response(null, { status }));
    await controller.load(query); await controller.load();
    expect(controller.view.data).toBeNull();
    expect(controller.view.denied).toBe(true);
    expect(lost).toBe(1);
    await controller.load(); expect(calls).toBe(2);
  }
});

test('superseded and disposed responses cannot restore rows or clear a newer authorized scope', async () => {
  const pending: ((response: Response) => void)[] = []; let lost = 0;
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => lost++, () => new Promise(resolve => pending.push(resolve)));
  const old = controller.load(query), next = controller.load({ ...query, status: 'active' });
  pending[1]!(json({ ...receipt, status: 'active' })); await next;
  pending[0]!(new Response(null, { status: 404 })); await old;
  expect(controller.view.data?.status).toBe('active'); expect(lost).toBe(0);
  const last = controller.load(query); controller.dispose(); pending[2]!(json(receipt)); await last;
  expect(controller.view.data).toBeNull(); expect(lost).toBe(0);
});

test('bounded response reader cancels oversized bodies without exposing metrics', async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); }, cancel() { cancelled = true; } });
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => new Response(stream));
  await controller.load(query);
  expect(cancelled).toBe(true); expect(controller.view.data).toBeNull(); expect(controller.view.verified).toBe(false);
});
