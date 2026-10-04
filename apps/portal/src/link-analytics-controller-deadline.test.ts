import { expect, test } from 'bun:test';
import { LinkAnalyticsController } from './link-analytics-controller';
const range = { from: '2026-10-01', to: '2026-10-01' };
const receipt = { link: { id: 'link', contentId: 'content', projectId: 'project' }, ...range };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function clock() {
  const timers: { fire(): void; cancelled: boolean }[] = [];
  const deadline = (fire: () => void) => { const timer = { fire, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; };
  return { timers, deadline };
}
const validate = (value: unknown) => JSON.stringify(value) === JSON.stringify(receipt) ? receipt : null;

test('ignored fetch deadline settles with retained context and cancels a late response body', async () => {
  const time = clock(); let changed = 0, signal: AbortSignal | undefined, late!: (response: Response) => void, cancelled = false, calls = 0;
  const controller = new LinkAnalyticsController('content', 'project', 'link', () => changed++, () => {}, async (_url, init) => {
    signal = init?.signal ?? undefined;
    return ++calls === 1 ? Response.json(receipt) : new Promise(resolve => { late = resolve; });
  }, validate, time.deadline);
  await controller.load(range); changed = 0;
  const loading = controller.load(range); time.timers[1]!.fire(); await tick();
  expect(signal?.aborted).toBe(true); expect(controller.view.loading).toBe(false); expect(controller.view.verified).toBe(false);
  expect(controller.view.data).toEqual(receipt); expect(controller.view.error).not.toBe(''); expect(changed).toBe(2);
  await loading; expect(time.timers.every(timer => timer.cancelled)).toBe(true);
  late(new Response(new ReadableStream({ cancel() { cancelled = true; } }))); await tick();
  expect(cancelled).toBe(true); expect(controller.view.verified).toBe(false); expect(changed).toBe(2);
});

test('stalled stream deadline settles even when stream cancellation also hangs', async () => {
  const time = clock(); let cancelled = false, calls = 0;
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{')); }, cancel() { cancelled = true; return new Promise(() => {}); } });
  const controller = new LinkAnalyticsController('content', 'project', 'link', () => {}, () => {}, async () => ++calls === 1 ? Response.json(receipt) : new Response(stream), validate, time.deadline);
  await controller.load(range);
  const loading = controller.load(range); await tick(); time.timers[1]!.fire(); await tick();
  expect(controller.view.loading).toBe(false); expect(controller.view.verified).toBe(false); expect(controller.view.error).not.toBe(''); expect(cancelled).toBe(true); expect(controller.view.data).toEqual(receipt);
  await loading; expect(time.timers.every(timer => timer.cancelled)).toBe(true);
});

test('supersede and dispose settle ignored requests, cancel their clocks and ignore late denial', async () => {
  const time = clock(); const pending: ((response: Response) => void)[] = []; let denied = 0, changed = 0;
  const controller = new LinkAnalyticsController('content', 'project', 'link', () => changed++, () => denied++, () => new Promise(resolve => pending.push(resolve)), validate, time.deadline);
  const first = controller.load(range), second = controller.load(range); await tick();
  expect(time.timers[0]!.cancelled).toBe(true);
  pending[1]!(Response.json(receipt)); await second; await first;
  const last = controller.load(range); controller.dispose(); await tick();
  expect(time.timers.every(timer => timer.cancelled)).toBe(true); await last;
  const notifications = changed; pending[0]!(new Response(null, { status: 404 })); pending[2]!(new Response(null, { status: 401 })); await tick();
  expect(changed).toBe(notifications); expect(denied).toBe(0);
});

test('reentrant notification cannot let an old finalizer clear a newer request or its deadline', async () => {
  const time = clock(); let nested: Promise<void> | undefined, controller!: LinkAnalyticsController<typeof receipt>, notifications = 0;
  controller = new LinkAnalyticsController('content', 'project', 'link', () => {
    if (++notifications === 1) nested = controller.load(range);
  }, () => {}, () => new Promise(() => {}), validate, time.deadline);
  const outer = controller.load(range); await tick();
  expect(time.timers[0]!.cancelled).toBe(true); expect(time.timers[1]!.cancelled).toBe(false);
  time.timers[0]!.fire(); expect(controller.view.loading).toBe(true);
  time.timers[1]!.fire(); await tick(); expect(controller.view.loading).toBe(false);
  await outer; await nested; expect(time.timers.every(timer => timer.cancelled)).toBe(true);
});
