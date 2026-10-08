import { expect, test } from 'bun:test';
import { CaptureAdmission } from '../src/capture-admission';
import type { StepScreenshotCaptureRecoveryRecord } from '../src/step-screenshot-capture-storage';
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; };
const pending = { recovery: { type: 'pending' } } as StepScreenshotCaptureRecoveryRecord;
const confirmed = { recovery: { type: 'confirmed' } } as StepScreenshotCaptureRecoveryRecord;
test('simultaneous popup and panel claims reserve capture before the first asynchronous storage read', async () => {
  for (const first of ['workflowStart', 'stepScreenshot'] as const) {
    const wait = deferred(); let calls = 0;
    const admission = new CaptureAdmission({ workflowRecord: async () => null, stepScreenshotRecord: async () => { await wait.promise; return null; } });
    const winning = admission[first](async () => { calls++; return 'saved'; });
    const other = first === 'workflowStart' ? 'stepScreenshot' : 'workflowStart';
    await expect(admission[other](async () => { calls++; })).rejects.toMatchObject({ status: 409 });
    expect(calls).toBe(0); wait.resolve(); expect(await winning).toBe('saved'); expect(calls).toBe(1);
  }
});
test('pending single screenshots block workflow Start; confirmed Return receipts permit it', async () => {
  let record: StepScreenshotCaptureRecoveryRecord | null = pending, calls = 0;
  const admission = new CaptureAdmission({ workflowRecord: async () => null, stepScreenshotRecord: async () => record });
  await expect(admission.workflowStart(async () => { calls++; })).rejects.toMatchObject({ status: 409 });
  record = confirmed; await admission.workflowStart(async () => { calls++; }); expect(calls).toBe(1);
  await expect(admission.stepScreenshot(async () => { calls++; })).rejects.toMatchObject({ status: 409 });
  record = null; await admission.stepScreenshot(async () => { calls++; }); expect(calls).toBe(2);
});
test('workflow recovery blocks single screenshot acquisition and failed reads fail closed but release admission', async () => {
  let workflow: unknown | null = {}, fail = false, calls = 0;
  const admission = new CaptureAdmission({ workflowRecord: async () => { if (fail) throw Error('storage unavailable'); return workflow; }, stepScreenshotRecord: async () => null });
  await expect(admission.stepScreenshot(async () => { calls++; })).rejects.toMatchObject({ status: 409 });
  workflow = null; fail = true; await expect(admission.stepScreenshot(async () => { calls++; })).rejects.toThrow('storage unavailable');
  expect(calls).toBe(0); fail = false; await admission.stepScreenshot(async () => { calls++; }); expect(calls).toBe(1);
});
test('ownership lasts through persistence and network work, and rejection releases it without executing a competing request', async () => {
  const wait = deferred(), admission = new CaptureAdmission({ workflowRecord: async () => null, stepScreenshotRecord: async () => null });
  let entered!: () => void; const started = new Promise<void>(done => { entered = done; });
  const winning = admission.stepScreenshot(async () => { entered(); await wait.promise; throw Error('write failed'); });
  await started; await expect(admission.workflowStart(async () => 'unexpected')).rejects.toMatchObject({ status: 409 });
  wait.resolve(); await expect(winning).rejects.toThrow('write failed');
  expect(await admission.workflowStart(async () => 'new')).toBe('new');
});
test('aborted storage reads release only their own reservation and never resume retired work', async () => {
  const oldRead = deferred(), newRead = deferred(), abort = new AbortController();
  let reads = 0, oldCalls = 0, newCalls = 0;
  const admission = new CaptureAdmission({ workflowRecord: async () => null,
    stepScreenshotRecord: async () => { await (++reads === 1 ? oldRead.promise : newRead.promise); return null; } });
  const old = admission.workflowStart(async () => { oldCalls++; }, abort.signal);
  abort.abort(); await expect(old).rejects.toMatchObject({ status: 408 });
  const current = admission.workflowStart(async () => { newCalls++; });
  oldRead.resolve(); await Promise.resolve(); await Promise.resolve();
  await expect(admission.workflowStart(async () => 'unexpected')).rejects.toMatchObject({ status: 409 });
  expect(oldCalls).toBe(0); expect(newCalls).toBe(0);
  newRead.resolve(); await current; expect(newCalls).toBe(1);
});
