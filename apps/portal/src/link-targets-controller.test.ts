import { expect, test } from 'bun:test';
import { ProjectLinkTargetsController } from './link-targets-controller';
const projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const query = { kind: 'all' as const, q: '', page: 1 };
const receipt = { ...query, projectId, canManage: true, pageSize: 25, total: 0, items: [] };

test('Publication discovery confirms only exact Project, query and page with credentialed GET', async () => {
 let path = '', init: RequestInit | undefined;
 const selected = { ...query, q: 'Research & citations', page: 2 };
 const controller = new ProjectLinkTargetsController(projectId, () => {}, () => {}, async (input, options) => {
  path = String(input); init = options; return Response.json({ ...receipt, ...selected });
 });
 await controller.load(selected);
 expect(controller.view.verified).toBe(true);
 expect(controller.view.data?.q).toBe(selected.q);
 const url = new URL(path, 'http://localhost');
 expect(url.pathname).toBe(`/api/projects/${projectId}/link-targets`);
 expect(Object.fromEntries(url.searchParams)).toEqual({ kind: 'all', q: selected.q, page: '2' });
 expect(init?.credentials).toBe('same-origin'); expect(init?.cache).toBe('no-store');
 for (const change of [{ projectId: '01M42KX1W0NAFZ9ESV645KZS2X' }, { kind: 'demo' }, { q: 'different' }, { page: 2 }]) {
  const wrong = new ProjectLinkTargetsController(projectId, () => {}, () => {}, async () => Response.json({ ...receipt, ...change }));
  await wrong.load(); expect(wrong.view.data).toBeNull(); expect(wrong.view.verified).toBe(false); expect(wrong.view.error).not.toBe('');
 }
});

test('Superseded discoveries cancel and cannot reveal old page metadata after the new receipt', async () => {
 let finish!: (response: Response) => void, cancelled = false, signal: AbortSignal | undefined;
 let calls = 0;
 const controller = new ProjectLinkTargetsController(projectId, () => {}, () => {}, async (_input, init) => {
  if (++calls === 1) { signal = init?.signal as AbortSignal; return new Promise<Response>(resolve => { finish = resolve; }); }
  return Response.json({ ...receipt, q: 'new' });
 });
 const old = controller.load(); await controller.load({ ...query, q: 'new' }); await old;
 expect(signal?.aborted).toBe(true); expect(controller.view.data?.q).toBe('new');
 finish(new Response(new ReadableStream({ cancel() { cancelled = true; } })));
 await Promise.resolve(); await Promise.resolve();
 expect(cancelled).toBe(true); expect(controller.view.data?.q).toBe('new'); controller.dispose();
});

test('Deadline settles noncooperative fetch and streamed body while preserving filters for Retry', async () => {
 for (const body of [false, true]) {
  let expire!: () => void, retired = 0, cancelled = false;
  const controller = new ProjectLinkTargetsController(projectId, () => {}, () => {}, async () => body
   ? new Response(new ReadableStream({ cancel() { cancelled = true; } }))
   : new Promise<Response>(() => {}), callback => { expire = callback; return () => { retired++; }; });
  const pending = controller.load({ ...query, q: 'retained' });
  if (body) { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  expire(); await pending;
  expect(controller.view.loading).toBe(false); expect(controller.view.verified).toBe(false);
  expect(controller.view.query.q).toBe('retained'); expect(controller.view.error).not.toBe('');
  expect(retired).toBe(1); if (body) expect(cancelled).toBe(true);
 }
});

test('Current denial clears verified private metadata without consuming a stalled body, and is terminal', async () => {
 let calls = 0, lost = 0, cancelled = false;
 const controller = new ProjectLinkTargetsController(projectId, () => {}, () => lost++, async () => ++calls === 1
  ? Response.json(receipt) : new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 404 }));
 await controller.load(); expect(controller.view.verified).toBe(true);
 await controller.load(); expect(controller.view.data).toBeNull(); expect(controller.view.denied).toBe(true);
 expect(cancelled).toBe(true); expect(lost).toBe(1); await controller.load(); expect(calls).toBe(2);
 controller.dispose(); expect(controller.view.data).toBeNull();
});
