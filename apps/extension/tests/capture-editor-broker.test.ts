import { expect, test } from 'bun:test';
import { CaptureEditorBroker, captureEditorCommand } from '../src/capture-editor-broker';
import { CaptureEditorPreparation } from '../src/capture-editor-preparation';
import type { CaptureEditorHint, AnyCaptureEditorHint } from '@ossie/shared';
const id = (n: number) => `01K6M00000000000000000000${n}`;
const hint: CaptureEditorHint = { version: 1, origin: 'https://ossie.example', projectId: id(4), destination: {
  type: 'existing', kind: 'document', contentId: id(5), expectedGeneration: 1, expectedRevision: 3,
  placement: { sectionId: id(6), previousBlockId: null, nextBlockId: null },
} };
function fixture(kind: 'document' | 'demo' = 'document') {
  let stored: Record<string, unknown> = {}, record: unknown = null;
  let authority = { scope: { instanceId: id(1), origin: hint.origin, userId: id(2), organizationId: id(3), projectId: id(4) }, credential: 'private', expiresAt: Date.now() + 60_000 };
  const calls: string[] = [];
  let hold: (() => Promise<void>) | undefined;
  let holdPage: (() => Promise<void>) | undefined;
  const proposed: AnyCaptureEditorHint = kind === 'demo' ? { ...hint, destination: { type: 'existing', kind: 'demo', contentId: id(5), expectedGeneration: 1,
    expectedRevision: 3, placement: { chapterId: id(6), previousScreenId: null, nextScreenId: null } } } : hint;
  const review = { content: { id: id(5), projectId: id(4), kind, title: 'Saved content', generation: 1, revision: 3 },
    gap: { kind, parent: { id: id(6), title: 'Parent', position: 1 }, position: 1, previous: null, next: null } };
  const preparation = new CaptureEditorPreparation({ async get() { return structuredClone(stored); }, async set(value) { stored = structuredClone(value); }, async remove() { stored = {}; } });
  const broker = new CaptureEditorBroker({ preparation,
    async authority() { return structuredClone(authority); }, async captureRecord() { return record; },
    async readHint() { calls.push('page'); await holdPage?.(); return structuredClone(proposed); },
    async review() { calls.push('review'); await hold?.(); return structuredClone(review); },
  });
  return { broker, calls, preparation, review, proposed, stored: () => stored,
    changeCredential() { authority.credential = 'replacement'; }, expire() { authority.expiresAt = 1; },
    changeScope() { authority.scope.userId = id(8); }, capture(value: unknown) { record = value; },
    hold(callback: () => Promise<void>) { hold = callback; }, holdPage(callback: () => Promise<void>) { holdPage = callback; },
    corruptReview() { review.content.revision = 4; } };
}
test('exact action-only command parsing rejects extras and accessors before side effects', () => {
  for (const action of ['captureEditorPrepare', 'captureEditorReview', 'captureEditorClear']) expect(captureEditorCommand({ action })).toBe(action);
  let invoked = false;
  for (const value of [{ action: 'captureEditorPrepare', hint }, { action: 'captureStart' }, [], Object.create({ action: 'captureEditorReview' }),
    Object.defineProperty({}, 'action', { enumerable: true, get() { invoked = true; return 'captureEditorPrepare'; } })]) expect(() => captureEditorCommand(value)).toThrow();
  expect(invoked).toBe(false);
});
test('Demo preparation and popup-reopened review retain its exact kind while independently rejecting mismatched review geometry', async () => {
  const f = fixture('demo');
  expect(await f.broker.prepare()).toEqual({ hint: f.proposed, review: f.review });
  expect(await f.broker.review()).toEqual({ hint: f.proposed, review: f.review });
  expect(f.calls).toEqual(['page', 'review', 'review']);
  f.review.content.kind = 'document'; f.review.gap.kind = 'document';
  await expect(f.broker.review()).rejects.toThrow(); expect(f.stored()).toEqual({});
});
test('explicit preparation reads editor once; later fresh review never reads the target tab or starts recording', async () => {
  const f = fixture(); expect(await f.broker.prepare()).toEqual({ hint, review: f.review });
  expect(await f.broker.review()).toEqual({ hint, review: f.review }); expect(f.calls).toEqual(['page', 'review', 'review']);
  await f.broker.clear(); expect(await f.broker.review()).toBeNull(); expect(f.stored()).toEqual({});
});
test('any existing capture, including a saved receipt, blocks preparation and review', async () => {
  for (const record of [{ localState: 'recording' }, { localState: 'saved' }]) {
    const f = fixture(); f.capture(record); await expect(f.broker.prepare()).rejects.toThrow();
    await expect(f.broker.review()).rejects.toThrow(); expect(f.calls).toEqual([]); expect(f.stored()).toEqual({});
  }
});
test('stale fresh review clears the proposal and cannot return checked authority', async () => {
  const f = fixture(); await f.broker.prepare(); f.corruptReview();
  await expect(f.broker.review()).rejects.toThrow(); expect(f.stored()).toEqual({});
});
test('late credential, account, expiry and capture changes retire a pending preparation', async () => {
  for (const mutation of ['changeCredential', 'changeScope', 'expire', 'capture'] as const) {
    const f = fixture(); let release!: () => void, entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    f.hold(() => { entered(); return new Promise<void>(resolve => { release = resolve; }); });
    const pending = f.broker.prepare(); await started;
    if (mutation === 'capture') f.capture({ localState: 'recording' }); else f[mutation]();
    release(); await expect(pending).rejects.toThrow(); expect(f.stored()).toEqual({});
  }
});
test('explicit clear retires a pending fresh review without resurrecting the hint', async () => {
  const f = fixture(); let release!: () => void, entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  f.hold(() => { entered(); return new Promise<void>(resolve => { release = resolve; }); });
  const pending = f.broker.prepare(); await started; const clearing = f.broker.clear(); release();
  await expect(pending).rejects.toThrow(); await clearing; expect(f.stored()).toEqual({});
});
test('clear settles while the native editor read is still pending and its late result cannot store a proposal', async () => {
  const f = fixture(); let release!: () => void, entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  f.holdPage(() => { entered(); return new Promise<void>(resolve => { release = resolve; }); });
  const pending = f.broker.prepare(); await started;
  const clearing = f.broker.clear();
  try {
    expect(await Promise.race([clearing.then(() => true), Bun.sleep(50).then(() => false)])).toBe(true);
  } finally { release(); await pending.catch(() => {}); await clearing; }
  expect(f.stored()).toEqual({}); expect(f.calls).toEqual(['page']);
});
