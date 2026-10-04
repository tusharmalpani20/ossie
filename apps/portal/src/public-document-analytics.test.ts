import { expect, test } from 'bun:test';
import { createId } from '@ossie/shared';
import { PublicDocumentAnalytics } from './public-document-analytics';

const key = 'ab'.repeat(32);
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
test('counts only activated reads and serializes one view before deduplicated reached Steps', async () => {
  const calls: { body: unknown; init: RequestInit }[] = [];
  const transport = async (_: string, init: RequestInit) => { calls.push({ body: JSON.parse(init.body as string), init }); return new Response(null, { status: 204 }); };
  const step = createId(), collector = new PublicDocumentAnalytics('/public', [step], key, transport);
  collector.reached(step); await settle(); expect(calls).toHaveLength(0);
  collector.activate(); await settle(); collector.reached(step); collector.activate(); await settle();
  expect(calls.map(call => call.body)).toEqual([{ kind: 'view', visitKey: key }, { kind: 'reached', visitKey: key, stepId: step }]);
  expect(calls.every(call => call.init.credentials === 'omit' && call.init.cache === 'no-store')).toBe(true);
  collector.pause();
});
test('pause aborts an ambiguous request and reactivation retries its exact identity before progress', async () => {
  let finish!: (response: Response) => void;
  const bodies: unknown[] = [], signals: AbortSignal[] = [];
  const step = createId(), collector = new PublicDocumentAnalytics('/public', [step], key, async (_, init) => {
    bodies.push(JSON.parse(init.body as string)); signals.push(init.signal as AbortSignal);
    return bodies.length === 1 ? new Promise(resolve => { finish = resolve; }) : new Response(null, { status: 204 });
  });
  collector.activate(); collector.reached(step); collector.pause(); expect(signals[0]!.aborted).toBe(true);
  collector.activate(); finish(new Response(null, { status: 204 })); await settle();
  expect(bodies).toEqual([{ kind: 'view', visitKey: key }, { kind: 'view', visitKey: key }, { kind: 'reached', visitKey: key, stepId: step }]);
  collector.pause();
});
test('authority loss stops retries and invented Steps never enter the bounded queue', async () => {
  let calls = 0;
  const collector = new PublicDocumentAnalytics('/public', [createId()], key, async () => { calls++; return new Response(null, { status: 404 }); });
  collector.reached(createId()); collector.activate(); await settle(); collector.activate(); await settle();
  expect(calls).toBe(1); collector.pause();
});
test('network failures retry on a fresh visible activation without creating another visit key', async () => {
  const bodies: unknown[] = [];
  const collector = new PublicDocumentAnalytics('/public', [], key, async (_, init) => {
    bodies.push(JSON.parse(init.body as string)); if (bodies.length === 1) throw Error('offline'); return new Response(null, { status: 204 });
  });
  collector.activate(); await settle(); collector.pause(); collector.activate(); await settle();
  expect(bodies).toEqual([{ kind: 'view', visitKey: key }, { kind: 'view', visitKey: key }]); collector.pause();
});

test('confirmed availability reactivation recovers three exhausted failures with the same visit and pending progress', async () => {
  const steps = [createId(), createId()], bodies: unknown[] = [];
  let available = false;
  const collector = new PublicDocumentAnalytics('/public', steps, key, async (_, init) => {
    bodies.push(JSON.parse(init.body as string));
    return new Response(null, { status: available ? 204 : 503 });
  });
  const waitForCalls = async (count: number) => {
    const deadline = performance.now() + 4500;
    while (bodies.length < count && performance.now() < deadline) await Bun.sleep(10);
    expect(bodies).toHaveLength(count);
    await settle();
  };
  try {
    collector.reached(steps[0]!);
    collector.reached(steps[1]!);
    collector.activate();
    // Exercise the real one-second and two-second retry timers, without a fake clock.
    await waitForCalls(3);
    await Bun.sleep(100);
    expect(bodies).toHaveLength(3);
    available = true;
    collector.activate();
    await waitForCalls(6);
    expect(bodies).toEqual([
      { kind: 'view', visitKey: key },
      { kind: 'view', visitKey: key },
      { kind: 'view', visitKey: key },
      { kind: 'view', visitKey: key },
      { kind: 'reached', visitKey: key, stepId: steps[0] },
      { kind: 'reached', visitKey: key, stepId: steps[1] },
    ]);
    collector.reached(steps[0]!);
    collector.reached(steps[1]!);
    collector.activate();
    await settle();
    expect(bodies).toHaveLength(6);
  } finally { collector.pause(); }
}, 10000);
