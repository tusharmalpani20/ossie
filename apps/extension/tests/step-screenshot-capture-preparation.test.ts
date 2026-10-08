import { expect, test } from 'bun:test';
import { StepScreenshotCapturePreparation, STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY as key } from '../src/step-screenshot-capture-preparation';
import type { CaptureStorageAdapter } from '../src/capture-storage';
const id = '01K6M000000000000000000001', operationId = '8465ef57-1081-4244-b68b-94e5982248ef', nextId = 'a465ef57-1081-4244-b68b-94e5982248ef';
const scope = () => ({ instanceId: id, origin: 'https://ossie.example', actorId: id, organizationId: id, projectId: id });
const hint = () => ({ version: 1 as const, origin: 'https://ossie.example', projectId: id, actorUserId: id, organizationId: id,
  target: { contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' } });
function fixture() {
  let raw: unknown, fail = false;
  const adapter: CaptureStorageAdapter = { async get() { return { [key]: raw }; }, async set(values) { if (fail) throw Error('storage'); raw = structuredClone(values[key]); }, async remove() { raw = undefined; } };
  return { store: new StepScreenshotCapturePreparation(adapter), setRaw(value: unknown) { raw = value; }, raw: () => raw, failWrite() { fail = true; } };
}
test('prepare snapshots owned scope/hint before queue and read returns independent bounded records', async () => {
  const f = fixture(), original = scope(), target = hint(); expect(await f.store.read()).toBeNull();
  const saving = f.store.prepare(original, target, operationId); original.actorId = 'bad'; target.target.generation = 2; await saving;
  const read = await f.store.read(); expect(read).toEqual({ version: 1, scope: scope(), hint: hint(), operationId, attempted: false });
  read!.hint.target.generation = 2; expect((await f.store.read())?.hint).toEqual(hint());
});
test('fresh ready same-scope intent replaces an old intent and stale popup cannot begin or clear it', async () => {
  const f = fixture(); await f.store.prepare(scope(), hint(), operationId); await f.store.prepare(scope(), { ...hint(), target: { ...hint().target, generation: 2 } }, nextId);
  await expect(f.store.begin(operationId)).rejects.toThrow(); await expect(f.store.clear(operationId)).rejects.toThrow(); expect((await f.store.read())?.operationId).toBe(nextId);
  await f.store.begin(nextId); expect((await f.store.read())?.attempted).toBe(true); await expect(f.store.begin(nextId)).rejects.toThrow();
});
test('attempt marker cannot be replaced or retired and foreign ready scope cannot silently relocate', async () => {
  const f = fixture(); await f.store.prepare(scope(), hint(), operationId);
  await expect(f.store.prepare({ ...scope(), instanceId: '01K6M000000000000000000002' }, hint(), nextId)).rejects.toThrow();
  await f.store.begin(operationId); await expect(f.store.prepare(scope(), hint(), nextId)).rejects.toThrow(); await f.store.retireReady(); expect((await f.store.read())?.attempted).toBe(true);
  await f.store.clear(operationId); expect(await f.store.read()).toBeNull(); await f.store.prepare(scope(), hint(), nextId); await f.store.retireReady(); expect(await f.store.read()).toBeNull();
});
test('malformed or unavailable records fail closed without getters or silent erasure', async () => {
  let invoked = false;
  const valid = { version: 1, scope: scope(), hint: hint(), operationId, attempted: false };
  for (const invalid of [null, { ...valid, credential: 'private' }, { ...valid, attempted: 'false' }, { ...valid, operationId: 'bad' },
    { ...valid, hint: { ...hint(), actorUserId: '01K6M000000000000000000002' } }, Object.create(valid),
    Object.defineProperty({ ...valid }, 'hint', { enumerable: true, get() { invoked = true; return hint(); } })]) {
    const f = fixture(); f.setRaw(invalid); await expect(f.store.read()).rejects.toThrow(); expect(f.raw()).toBe(invalid);
  } expect(invoked).toBe(false);
  const unavailable = new StepScreenshotCapturePreparation({ async get() { throw Error('offline'); }, async set() {}, async remove() {} }); await expect(unavailable.read()).rejects.toThrow();
});
test('prewrite failure preserves ready state; lost acknowledgement of attempted write fails the barrier but read sees attempted', async () => {
  const f = fixture(); await f.store.prepare(scope(), hint(), operationId); f.failWrite(); await expect(f.store.begin(operationId)).rejects.toThrow(); expect((await f.store.read())?.attempted).toBe(false);
  let raw: unknown, fail = false;
  const store = new StepScreenshotCapturePreparation({ async get() { return { [key]: raw }; }, async set(values) { raw = structuredClone(values[key]); if (fail) throw Error('Lost reply'); }, async remove() { raw = undefined; } });
  await store.prepare(scope(), hint(), operationId); fail = true; await expect(store.begin(operationId)).rejects.toThrow(); expect((await store.read())?.attempted).toBe(true);
  await expect(store.begin(operationId)).rejects.toThrow();
});
test('queued begin and clear resolve the original identity and clear cannot be bypassed by argument mutation', async () => {
  let raw: unknown, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const store = new StepScreenshotCapturePreparation({ async get() { return { [key]: raw }; }, async set(values) { await gate; raw = structuredClone(values[key]); }, async remove() { raw = undefined; } });
  const prepared = store.prepare(scope(), hint(), operationId), started = store.begin(operationId), cleared = store.clear(operationId);
  release(); await Promise.all([prepared, started, cleared]); expect(await store.read()).toBeNull();
});

test('a ready UUID cannot be rebound to another target and queued retirement preserves a begun attempt', async () => {
  const f = fixture(); await f.store.prepare(scope(), hint(), operationId);
  await expect(f.store.prepare(scope(), { ...hint(), target: { ...hint().target, generation: 2 } }, operationId)).rejects.toThrow();
  const begin = f.store.begin(operationId), retirement = f.store.retireReady(); await Promise.all([begin, retirement]); expect((await f.store.read())?.attempted).toBe(true);
});

test('retirement during a held intent read prevents late prepare, begin and clear mutations', async () => {
  for (const mutation of ['prepare', 'begin', 'clear'] as const) {
    let raw: unknown = mutation === 'prepare' ? undefined : { version: 1, scope: scope(), hint: hint(), operationId, attempted: false };
    const before = structuredClone(raw); let live = true, writes = 0, removals = 0;
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
    const store = new StepScreenshotCapturePreparation({ async get() { entered(); await gate; return { [key]: raw }; },
      async set(values) { writes++; raw = structuredClone(values[key]); }, async remove() { removals++; raw = undefined; } });
    const pending = mutation === 'prepare' ? store.prepare(scope(), hint(), operationId, () => live)
      : mutation === 'begin' ? store.begin(operationId, () => live) : store.clear(operationId, () => live);
    void pending.catch(() => {});
    await started; live = false; release(); await expect(pending).rejects.toThrow();
    expect(writes).toBe(0); expect(removals).toBe(0); expect(raw).toEqual(before);
  }
});
test('already retired intent mutations do not enter protected storage', async () => {
  let reads = 0, writes = 0;
  const store = new StepScreenshotCapturePreparation({ async get() { reads++; return {}; }, async set() { writes++; }, async remove() { writes++; } });
  await expect(store.prepare(scope(), hint(), operationId, () => false)).rejects.toThrow();
  await expect(store.begin(operationId, () => false)).rejects.toThrow();
  await expect(store.clear(operationId, () => false)).rejects.toThrow();
  expect(reads).toBe(0); expect(writes).toBe(0);
});
test('a queued intent mutation rechecks ownership before reading after an earlier operation settles', async () => {
  for (const mutation of ['prepare', 'begin', 'clear'] as const) {
    let raw: unknown = mutation === 'prepare' ? undefined : { version: 1, scope: scope(), hint: hint(), operationId, attempted: false };
    const before = structuredClone(raw); let live = true, reads = 0, changes = 0, entered!: () => void, release!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
    const store = new StepScreenshotCapturePreparation({ async get() { reads++; entered(); await gate; return { [key]: raw }; },
      async set(values) { changes++; raw = values[key]; }, async remove() { changes++; raw = undefined; } });
    const reading = store.read(); await started;
    const queued = mutation === 'prepare' ? store.prepare(scope(), hint(), operationId, () => live)
      : mutation === 'begin' ? store.begin(operationId, () => live) : store.clear(operationId, () => live);
    void queued.catch(() => {}); live = false; release(); await reading;
    await expect(queued).rejects.toThrow(); expect(reads).toBe(1); expect(changes).toBe(0); expect(raw).toEqual(before);
  }
});
