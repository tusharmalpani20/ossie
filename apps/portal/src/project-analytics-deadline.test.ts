import { expect, test } from 'bun:test';
import { ProjectDocumentAnalyticsController } from './project-document-analytics-controller';

const projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const query = { from: '2026-10-01', to: '2026-10-01', status: 'all' as const, page: 1 };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function clock() {
  let expire!: () => void;
  let cancelled = false;
  return { deadline(callback: () => void) { expire = callback; return () => { cancelled = true; }; }, fire() { expire(); }, cancelled: () => cancelled };
}

test('Project read deadline settles an ignored fetch without losing its query', async () => {
  const time = clock(); let late!: (response: Response) => void, bodyCancelled = false;
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {},
    () => new Promise(resolve => { late = resolve; }), undefined, time.deadline);
  const pending = controller.load(query); time.fire(); await tick();
  expect(controller.view.loading).toBe(false); expect(controller.view.error).not.toBe('');
  expect(controller.view.query).toEqual(query); expect(controller.view.data).toBeNull();
  await pending; expect(time.cancelled()).toBe(true);
  late(new Response(new ReadableStream({ cancel() { bodyCancelled = true; } }))); await tick();
  expect(bodyCancelled).toBe(true);
});

test('Project stream deadline settles even when underlying cancellation never does', async () => {
  const time = clock(); let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{')); }, cancel() { cancelled = true; return new Promise(() => {}); } });
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => {}, async () => new Response(stream), undefined, time.deadline);
  const pending = controller.load(query); await tick(); time.fire(); await tick();
  expect(controller.view.loading).toBe(false); expect(controller.view.error).not.toBe('');
  expect(cancelled).toBe(true); await pending; expect(time.cancelled()).toBe(true);
});

test('Project disposal retires ignored transport before late denial can clear new context', async () => {
  let late!: (response: Response) => void, lost = 0; const time = clock();
  const controller = new ProjectDocumentAnalyticsController(projectId, () => {}, () => lost++, () => new Promise(resolve => { late = resolve; }), undefined, time.deadline);
  const pending = controller.load(query); controller.dispose(); await tick();
  expect(time.cancelled()).toBe(true); await pending;
  late(new Response(null, { status: 403 })); await tick(); expect(lost).toBe(0); expect(controller.view.data).toBeNull();
});
