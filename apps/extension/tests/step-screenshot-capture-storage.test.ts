import { expect, test } from 'bun:test';
import { StepScreenshotCaptureStorage, STEP_SCREENSHOT_CAPTURE_STORAGE_KEY as key, type StepScreenshotCapturePendingRecord } from '../src/step-screenshot-capture-storage';
import type { CaptureStorageAdapter } from '../src/capture-storage';
const id = '01K6M000000000000000000001', operationId = '8465ef57-1081-4244-b68b-94e5982248ef';
const png = 'data:image/png;base64,' + btoa('\x89PNG\r\n\x1a\n');
const record = (): StepScreenshotCapturePendingRecord => ({ version: 1, scope: { instanceId: id, actorId: id, organizationId: id, projectId: id, origin: 'https://ossie.example' },
  operationId, target: { contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' }, recovery: { type: 'pending', pngDataUrl: png } });
const receipt = () => ({ operationId, instanceId: id, origin: 'https://ossie.example', organizationId: id, projectId: id, target: record().target, assetId: id, duplicate: false, createdAt: '2026-10-08T12:00:00.000Z' });
function fixture() {
  let value: unknown, failSet = false, failRemove = false, sets = 0;
  const adapter: CaptureStorageAdapter = { async get() { return { [key]: value }; }, async set(next) { sets++; if (failSet) throw Error('quota'); value = structuredClone(next[key]); }, async remove() { if (failRemove) throw Error('unavailable'); value = undefined; } };
  return { store: new StepScreenshotCaptureStorage(adapter), adapter, setRaw(raw: unknown) { value = raw; }, raw: () => value, sets: () => sets, failWrite() { failSet = true; }, failClear() { failRemove = true; } };
}
test('pending storage copies original arguments before queue and independently returns copied recovery', async () => {
  const f = fixture(), input = record(); expect(await f.store.read()).toBeNull();
  const saving = f.store.savePending(input, null); input.target.generation = 2; input.scope.actorId = 'bad'; await saving;
  const read = await f.store.read(); expect(read).toEqual(record()); read!.target.stepId = 'bad'; expect(await f.store.read()).toEqual(record());
});
test('confirmed receipt removes PNG in one write, freezes target and cannot become pending again', async () => {
  const f = fixture(); await f.store.savePending(record(), null);
  await expect(f.store.confirm(operationId, { ...receipt(), target: { ...receipt().target, causalSequence: '1' } })).rejects.toThrow();
  expect(await f.store.read()).toEqual(record()); await f.store.confirm(operationId, receipt());
  const saved = await f.store.read(); expect(saved?.recovery.type).toBe('confirmed'); expect(JSON.stringify(saved)).not.toContain(png);
  await expect(f.store.savePending(record(), operationId)).rejects.toThrow();
  await expect(f.store.confirm(operationId, { ...receipt(), assetId: '01K6M000000000000000000002' })).rejects.toThrow();
  await f.store.confirm(operationId, receipt()); expect((await f.store.read())?.recovery.type).toBe('confirmed');
});
test('pending bytes/scope/target/UUID are immutable and clear cannot remove another identity', async () => {
  const f = fixture(); await f.store.savePending(record(), null);
  for (const changed of [{ ...record(), operationId: 'a465ef57-1081-4244-b68b-94e5982248ef' }, { ...record(), target: { ...record().target, generation: 2 } },
    { ...record(), scope: { ...record().scope, actorId: '01K6M000000000000000000002' } }, { ...record(), recovery: { type: 'pending' as const, pngDataUrl: png + 'AAAA' } }]) await expect(f.store.savePending(changed, operationId)).rejects.toThrow();
  await expect(f.store.savePending(record(), null)).rejects.toThrow();
  await expect(f.store.clear('a465ef57-1081-4244-b68b-94e5982248ef')).rejects.toThrow(); expect(await f.store.read()).toEqual(record());
  await f.store.clear(operationId); expect(await f.store.read()).toBeNull();
});
test('malformed stored data fails closed without deletion, accessors or silent absence', async () => {
  let invoked = false;
  for (const invalid of [null, { ...record(), nativeBinding: {} }, { ...record(), scope: { ...record().scope, credential: 'private' } },
    { ...record(), recovery: { type: 'pending', pngDataUrl: 'data:image/png;base64,AAAA' } }, Object.create(record()),
    Object.defineProperty(record(), 'target', { enumerable: true, get() { invoked = true; return record().target; } })]) {
    const f = fixture(); f.setRaw(invalid); await expect(f.store.read()).rejects.toThrow(); expect(f.raw()).toBe(invalid); expect(f.sets()).toBe(0);
  } expect(invoked).toBe(false);
});
test('storage failure preserves prior pixels and restart offers only recovery, no native/runtime fields', async () => {
  const f = fixture(); await f.store.savePending(record(), null); f.failWrite();
  await expect(f.store.confirm(operationId, receipt())).rejects.toThrow(); expect(await f.store.read()).toEqual(record());
  const restarted = new StepScreenshotCaptureStorage(f.adapter); expect(await restarted.read()).toEqual(record());
  f.failClear(); await expect(f.store.clear(operationId)).rejects.toThrow(); expect(await f.store.read()).toEqual(record());
});
test('serialized clear waits for pending persistence and argument mutation cannot resurrect an item', async () => {
  let release!: () => void, raw: unknown;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const store = new StepScreenshotCaptureStorage({ async get() { return { [key]: raw }; }, async set(values) { await gate; raw = structuredClone(values[key]); }, async remove() { raw = undefined; } });
  const pending = store.savePending(record(), null), clearing = store.clear(operationId); release(); await Promise.all([pending, clearing]); expect(await store.read()).toBeNull();
});

test('exact6MiB recovery bytes fit the whole record budget; larger pixels fail before storage', async () => {
  const f = fixture(), bytes = '\x89PNG\r\n\x1a\n' + '\0'.repeat(6 * 1024 * 1024 - 8);
  const boundary = { ...record(), recovery: { type: 'pending' as const, pngDataUrl: 'data:image/png;base64,' + btoa(bytes) } };
  await f.store.savePending(boundary, null); expect((await f.store.read())?.recovery.type).toBe('pending');
  const before = f.raw();
  await expect(f.store.savePending({ ...record(), recovery: { type: 'pending', pngDataUrl: 'data:image/png;base64,' + btoa(bytes + '\0') } }, operationId)).rejects.toThrow();
  expect(f.raw()).toBe(before); expect(f.sets()).toBe(1);
});
test('unavailable adapter never reports empty recovery, and confirmation owns arguments before serialization', async () => {
  const unavailable = new StepScreenshotCaptureStorage({ async get() { throw Error('offline'); }, async set() {}, async remove() {} });
  await expect(unavailable.read()).rejects.toThrow('could not read');
  let release!: () => void, raw: unknown;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const store = new StepScreenshotCaptureStorage({ async get() { return { [key]: raw }; }, async set(values) { await gate; raw = structuredClone(values[key]); }, async remove() { raw = undefined; } });
  const pending = store.savePending(record(), null), operation = receipt(), confirming = store.confirm(operationId, operation);
  operation.target.causalSequence = '1'; operation.assetId = 'bad'; release(); await Promise.all([pending, confirming]);
  const saved = await store.read(); if (saved?.recovery.type !== 'confirmed') throw Error('Expected confirmed receipt');
  expect(saved.recovery.operation).toEqual(receipt());
});

test('committed-but-rejected storage replies fail the barrier while a fresh read recovers the durable state', async () => {
  let raw: unknown, writes = 0;
  const store = new StepScreenshotCaptureStorage({ async get() { return { [key]: raw }; }, async set(values) {
    writes++; raw = structuredClone(values[key]); throw Error('Lost write acknowledgement');
  }, async remove() { raw = undefined; } });
  await expect(store.savePending(record(), null)).rejects.toThrow('Check the original recovery item');
  expect(await store.read()).toEqual(record()); expect(writes).toBe(1);
  await expect(store.confirm(operationId, receipt())).rejects.toThrow('Check the original recovery item');
  const confirmed = await store.read(); expect(confirmed?.recovery.type).toBe('confirmed'); expect(JSON.stringify(confirmed)).not.toContain(png); expect(writes).toBe(2);
  await store.confirm(operationId, receipt()); expect(writes).toBe(2);
});
