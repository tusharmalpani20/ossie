import { expect, test } from 'bun:test';
import { ApiError, type Session } from './core';
import { captureDestinationCollectionRoutes } from './capture-destinations';
const id = (n: number) => `01K6M000000000000000000${String(n).padStart(3,'0')}`;
const auth: Session = { id: id(1), user_id: id(2), name: 'Private editor', email: 'editor@example.test', active_organization_id: id(3) };
const path = `/api/extension/projects/${id(4)}/capture-destinations`;
const request = (search = '?kind=document', method = 'GET', signal?: AbortSignal) => new Request(`https://ossie.example.test${path}${search}`, { method, signal });
const raw = () => ({ items: [{ id: id(5), organizationId: id(3), projectId: id(4), kind: 'document', title: '  Article references  ', generation: 2, revision: 9,
  summary: 'Private prose', createdBy: { id: id(2), name: 'Private editor' }, sectionCount: 2, stepCount: 8 }], total: 1, totalAll: 1, page: 1, pageSize: 25 });
async function rejects(run: () => Promise<unknown>, status: number) {
  try { await run(); throw Error('Expected rejection'); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); expect((error as ApiError).data).toBeUndefined(); }
}

test('fixed existing destination GET delegates once to active Content collection with unchanged actor and reduces private payload', async () => {
  let calls = 0;
  const response = await captureDestinationCollectionRoutes(request('?kind=document&q=%25_%20citation&sort=name&page=1&pageSize=25'), auth, async (target, actor) => {
    calls++; expect(actor).toBe(auth); expect(target.method).toBe('GET'); expect(new URL(target.url).origin).toBe('https://ossie.example.test');
    expect(new URL(target.url).pathname).toBe(`/api/projects/${id(4)}/contents`);
    expect(new URL(target.url).searchParams.get('q')).toBe('%_ citation');
    expect(new URL(target.url).searchParams.get('sort')).toBe('name');
    expect(target.headers.has('cookie')).toBe(false); return Response.json(raw());
  });
  expect(calls).toBe(1); expect(response?.status).toBe(200); expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
  expect(await response?.json()).toEqual({ items: [{ id: id(5), projectId: id(4), kind: 'document', title: '  Article references  ', generation: 2, revision: 9 }], total: 1, totalAll: 1, page: 1, pageSize: 25 });
});
test('unmatched endpoints are never delegated and exact discovery cannot proxy mutation or unsupported query fields', async () => {
  let calls = 0; const read = async () => { calls++; return Response.json(raw()); };
  for (const route of [`${path}/extra`, `/api/projects/${id(4)}/contents`, `/api/extension/contents/${id(5)}`, `/api/extension/projects/${id(4)}/content-operations/${crypto.randomUUID()}`])
    expect(await captureDestinationCollectionRoutes(new Request(`https://ossie.example.test${route}`), auth, read)).toBeNull();
  await rejects(() => captureDestinationCollectionRoutes(request('', 'POST'), auth, read), 404);
  await rejects(() => captureDestinationCollectionRoutes(request(), null, read), 401);
  for (const search of ['', '?kind=pdf', '?kind=document&kind=demo', '?kind=document&status=deleted', '?kind=document&url=https://other.test', '?kind=document&page=0', '?kind=document&page=1000001', '?kind=document&pageSize=200', '?kind=document&sort=unknown', '?kind=document&q=%00'])
    await rejects(() => captureDestinationCollectionRoutes(request(search), auth, read), 422);
  expect(calls).toBe(0);
});
test('permission/session errors propagate and interrupted requests never disclose a completed late page', async () => {
  await rejects(() => captureDestinationCollectionRoutes(request(), auth, async () => { throw new ApiError(404, 'This Project is unavailable.'); }), 404);
  const controller = new AbortController(); controller.abort(); let called = false;
  await rejects(() => captureDestinationCollectionRoutes(request('?kind=document', 'GET', controller.signal), auth, async () => { called = true; return Response.json(raw()); }), 408);
  expect(called).toBe(false);
  const late = new AbortController();
  await rejects(() => captureDestinationCollectionRoutes(request('?kind=document', 'GET', late.signal), auth, async target => {
    expect(target.signal.aborted).toBe(false); late.abort(); expect(target.signal.aborted).toBe(true); return Response.json(raw());
  }), 408);
});
test('bad or wrong-scope reader results are failed reads; successful empty and literal no-match retain truthful totals', async () => {
  for (const bad of [null, new Response('not JSON'), Response.json({ ...raw(), items: [] }), Response.json({ ...raw(), items: [{ ...raw().items[0], projectId: id(9) }] }), Response.json({ ...raw(), items: [{ ...raw().items[0], kind: 'demo' }] })])
    await rejects(() => captureDestinationCollectionRoutes(request(), auth, async () => bad), 503);
  for (const [q, totalAll] of [['', 0], ['%_literal', 3]] as const) {
    const response = await captureDestinationCollectionRoutes(request(`?kind=document&q=${encodeURIComponent(q)}&page=8`), auth, async () => Response.json({ items: [], total: 0, totalAll, page: 1, pageSize: 25 }));
    expect(await response?.json()).toEqual({ items: [], total: 0, totalAll, page: 1, pageSize: 25 });
  }
});
