import { expect, test } from 'bun:test';
import { stepScreenshotCaptureCommand } from '../src/step-screenshot-capture-protocol';
const operationId = '8465ef57-1081-4244-b68b-94e5982248ef';
test('one-shot commands own only an exact action and original intent identity', () => {
  for (const action of ['captureStepScreenshotState', 'captureStepScreenshotPrepare']) {
    expect(stepScreenshotCaptureCommand({ action })).toEqual({ action });
    expect(() => stepScreenshotCaptureCommand({ action, operationId })).toThrow();
  }
  for (const action of ['captureStepScreenshotTake', 'captureStepScreenshotCheck', 'captureStepScreenshotRetry',
    'captureStepScreenshotClear', 'captureStepScreenshotDiscard', 'captureStepScreenshotReturn']) {
    const value = { action, operationId }, checked = stepScreenshotCaptureCommand(value);
    expect(checked).toEqual(value); expect(checked).not.toBe(value); value.operationId = 'changed';
    expect(checked).toEqual({ action, operationId });
    expect(() => stepScreenshotCaptureCommand({ action })).toThrow();
    for (const extra of [{ projectId: 'foreign' }, { target: {} }, { credential: 'secret' }, { pngDataUrl: 'pixels' }])
      expect(() => stepScreenshotCaptureCommand({ action, operationId, ...extra })).toThrow();
  }
});
test('invalid command descriptors and UUID coercion fail without invoking getters', () => {
  let invoked = false;
  const base = { action: 'captureStepScreenshotTake', operationId };
  for (const value of [null, [], Object.create(base), { ...base, [Symbol('extra')]: true },
    Object.defineProperty({ ...base }, 'action', { get() { invoked = true; return base.action; } }),
    Object.defineProperty({ ...base }, 'operationId', { enumerable: false }),
    Object.defineProperty({ ...base }, 'operationId', { get() { invoked = true; return operationId; } }),
    { ...base, operationId: { toString() { invoked = true; return operationId; } } }, { ...base, operationId: '' },
    { ...base, action: 'captureStart' }]) expect(() => stepScreenshotCaptureCommand(value)).toThrow();
  expect(invoked).toBe(false);
});
