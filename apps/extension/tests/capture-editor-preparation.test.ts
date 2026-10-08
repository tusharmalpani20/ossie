import { expect, test } from 'bun:test';
import { CaptureEditorPreparation, CAPTURE_EDITOR_PREPARATION_KEY, type CaptureEditorPreparationScope } from '../src/capture-editor-preparation';
import type { CaptureEditorHint, DemoCaptureEditorHint } from '@ossie/shared';

const id = (n: number) => `01K6M00000000000000000000${n}`;
const scope = (): CaptureEditorPreparationScope => ({ instanceId: id(1), origin: 'https://ossie.example', userId: id(2), organizationId: id(3), projectId: id(4) });
const hint = (): CaptureEditorHint => ({ version: 1, origin: scope().origin, projectId: id(4), destination: {
  type: 'existing', kind: 'document', contentId: id(5), expectedGeneration: 2, expectedRevision: 9,
  placement: { sectionId: id(6), previousBlockId: null, nextBlockId: id(7) },
} });
function fixture(initial?: unknown, delaySet?: () => Promise<void>) {
  let value = initial;
  const events: string[] = [];
  const slot = new CaptureEditorPreparation({
    async get(key) { events.push(`get:${key}`); return value === undefined ? {} : { [key]: value }; },
    async set(record) { events.push('set'); await delaySet?.(); value = structuredClone(record[CAPTURE_EDITOR_PREPARATION_KEY]); },
    async remove(key) { events.push(`remove:${key}`); value = undefined; },
  });
  return { slot, events, stored: () => value };
}
test('preparation owns exact bounded scope and hint copies; returned data cannot retarget the next read', async () => {
  const f = fixture(), inputScope = scope(), inputHint = hint();
  const writing = f.slot.prepare(inputScope, inputHint);
  inputScope.userId = id(8); inputHint.destination.placement.nextBlockId = null;
  await writing;
  expect(f.stored()).toEqual({ version: 1, scope: scope(), hint: hint() });
  expect(JSON.stringify(f.stored()).length).toBeLessThan(8192);
  const read = await f.slot.read(scope()); expect(read).toEqual(hint());
  if (read?.destination.kind !== 'document') throw Error('Expected the original Document proposal');
  read.destination.expectedRevision = 99; read.destination.placement.nextBlockId = null;
  expect(await f.slot.read(scope())).toEqual(hint());
});
test('every mismatched scope dimension removes preparation instead of transferring it', async () => {
  for (const patch of [{ instanceId: id(8) }, { origin: 'https://other.example' }, { userId: id(8) }, { organizationId: id(8) }, { projectId: id(8) }]) {
    const f = fixture({ version: 1, scope: scope(), hint: hint() });
    expect(await f.slot.read({ ...scope(), ...patch })).toBeNull();
    expect(f.stored()).toBeUndefined(); expect(f.events.at(-1)).toBe(`remove:${CAPTURE_EDITOR_PREPARATION_KEY}`);
  }
});
test('malformed stored records and unexpected sensitive fields are removed without invoking getters', async () => {
  let invoked = false;
  const accessor = Object.defineProperty({ version: 1, scope: scope() }, 'hint', { enumerable: true, get() { invoked = true; return hint(); } });
  for (const record of [null, [], {}, { version: 2, scope: scope(), hint: hint() },
    { version: 1, scope: scope(), hint: hint(), credential: 'secret' },
    { version: 1, scope: { ...scope(), tabId: 1 }, hint: hint() },
    { version: 1, scope: scope(), hint: { ...hint(), projectId: id(8) } },
    { version: 1, scope: scope(), hint: { ...hint(), prose: 'x'.repeat(9000) } }, accessor,
    Object.create({ version: 1, scope: scope(), hint: hint() })]) {
    const f = fixture(record); expect(await f.slot.read(scope())).toBeNull(); expect(f.stored()).toBeUndefined();
  }
  expect(invoked).toBe(false);
});
test('invalid preparation fails without overwriting a previously valid slot', async () => {
  const f = fixture(); await f.slot.prepare(scope(), hint());
  await expect(f.slot.prepare(scope(), { ...hint(), projectId: id(8) })).rejects.toThrow();
  await expect(f.slot.prepare({ ...scope(), userId: 'not-an-id' }, hint())).rejects.toThrow();
  await expect(f.slot.prepare({ ...scope(), credential: 'secret' } as CaptureEditorPreparationScope, hint())).rejects.toThrow();
  expect(await f.slot.read(scope())).toEqual(hint());
});
test('clear and reads wait for an earlier pending write, preventing resurrection or replacement removal', async () => {
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const f = fixture(undefined, () => blocked);
  const writing = f.slot.prepare(scope(), hint()), clearing = f.slot.clear(), reading = f.slot.read(scope());
  await Promise.resolve(); expect(f.events).toEqual(['set']);
  release(); await Promise.all([writing, clearing]); expect(await reading).toBeNull(); expect(f.stored()).toBeUndefined();
  const replacement = { ...hint(), destination: { ...hint().destination, expectedRevision: 10 } };
  await Promise.all([f.slot.prepare(scope(), hint()), f.slot.read({ ...scope(), userId: id(8) }), f.slot.prepare(scope(), replacement)]);
  expect(await f.slot.read(scope())).toEqual(replacement);
});
test('a failed operation does not poison later clear or preparation', async () => {
  let fail = true;
  const f = fixture(undefined, async () => { if (fail) { fail = false; throw new Error('session unavailable'); } });
  await expect(f.slot.prepare(scope(), hint())).rejects.toThrow('session unavailable');
  await f.slot.clear(); await f.slot.prepare(scope(), hint()); expect(await f.slot.read(scope())).toEqual(hint());
});
test('session slot owns Demo gaps and can replace a Document proposal without storing checked authority', async () => {
  const f = fixture(); await f.slot.prepare(scope(), hint());
  const demo: DemoCaptureEditorHint = { ...hint(), destination: { type: 'existing', kind: 'demo', contentId: id(5),
    expectedGeneration: 2, expectedRevision: 9, placement: { chapterId: id(6), previousScreenId: null, nextScreenId: id(7) } } };
  const writing = f.slot.prepare(scope(), demo); demo.destination.placement.nextScreenId = null; await writing;
  const expected = { ...demo, destination: { ...demo.destination, placement: { ...demo.destination.placement, nextScreenId: id(7) } } };
  expect(await f.slot.read(scope())).toEqual(expected);
  expect(f.stored()).toEqual({ version: 1, scope: scope(), hint: expected });
  await f.slot.clear(); expect(await f.slot.read(scope())).toBeNull();
});
