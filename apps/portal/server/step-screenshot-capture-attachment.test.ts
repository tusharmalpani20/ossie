import { expect, test } from 'bun:test';
import { checkedStepScreenshotCaptureAttachment, resolveStepScreenshotCaptureAttachment } from './step-screenshot-capture-attachment';
const id = '01K6M000000000000000000001', other = '01K6M000000000000000000002';
const scope = { instanceId: id, origin: 'https://ossie.example', organizationId: id, projectId: id,
  contentId: id, generation: 1, stepId: id, attachmentAssetId: id };
const stored = () => ({ ...scope, assetId: id, baselineDigest: 'a'.repeat(64), causalSequence: '7' });
test('capture attachment uses only an exact stored original scope and copied causal target', () => {
  const row = stored(), target = checkedStepScreenshotCaptureAttachment(row, scope);
  expect(target).toEqual({ contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '7' });
  row.causalSequence = '8'; expect(target.causalSequence).toBe('7');
  for (const field of ['instanceId', 'origin', 'organizationId', 'projectId', 'contentId', 'stepId', 'assetId'] as const) {
    const changed = { ...stored(), [field]: field === 'origin' ? 'https://another.example' : other };
    expect(() => checkedStepScreenshotCaptureAttachment(changed, scope)).toThrow('another attachment target');
  }
  expect(() => checkedStepScreenshotCaptureAttachment({ ...stored(), generation: 2 }, scope)).toThrow('another attachment target');
});
test('absent and stripped capture receipts authorize no attachment; malformed saved fences fail closed', () => {
  expect(() => checkedStepScreenshotCaptureAttachment(undefined, scope)).toThrow('Confirm the original screenshot');
  expect(() => checkedStepScreenshotCaptureAttachment({ ...stored(), projectId: null }, scope)).toThrow('no longer available');
  for (const bad of [{ baselineDigest: null }, { baselineDigest: 'x'.repeat(64) }, { causalSequence: '01' }, { causalSequence: '9223372036854775808' }])
    expect(() => checkedStepScreenshotCaptureAttachment({ ...stored(), ...bad }, scope)).toThrow('could not be checked');
});
test('missing configured origin and malformed capture UUID are refused before database access', async () => {
  const auth = { user_id: id } as never, uuid = 'abcd1234-5678-90ab-cdef-1234567890ab';
  await expect(resolveStepScreenshotCaptureAttachment(null as never, auth, scope, uuid)).rejects.toMatchObject({ status: 503 });
  await expect(resolveStepScreenshotCaptureAttachment(null as never, auth, scope, 'invalid', scope.origin)).rejects.toMatchObject({ status: 422 });
});
