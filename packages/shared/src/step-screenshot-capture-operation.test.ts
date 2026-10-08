import { expect, test } from 'bun:test';
import { validateStepScreenshotCaptureOperation, type StepScreenshotCaptureOperation } from './step-screenshot-capture';
const instanceId = '01K6M000000000000000000001', projectId = '01K6M000000000000000000002', organizationId = '01K6M000000000000000000003';
const contentId = '01K6M000000000000000000004', stepId = '01K6M000000000000000000005', assetId = '01K6M000000000000000000006';
const operationId = '8465ef57-1081-4244-b68b-94e5982248ef', origin = 'https://ossie.example';
const target = () => ({ contentId, generation: 2, stepId, baselineDigest: 'a'.repeat(64), causalSequence: '9007199254740993' });
const scope = () => ({ instanceId, projectId, organizationId, operationId, origin, target: target() });
const receipt = (): StepScreenshotCaptureOperation => ({ ...scope(), assetId, duplicate: false, createdAt: '2026-10-08T12:34:56.789Z' });
test('protected receipt owns literal original scope, exact bigint fence and independent copied target', () => {
  for (const duplicate of [false, true]) {
    const input = { ...receipt(), duplicate }, expected = scope();
    const checked = validateStepScreenshotCaptureOperation(input, expected)!;
    expect(checked).toEqual(input); expect(checked).not.toBe(input); expect(checked.target).not.toBe(input.target);
    input.target.generation = 3; expected.target.causalSequence = '0'; expect(checked.target).toEqual(target());
    checked.target.stepId = assetId; expect(input.target.stepId).toBe(stepId);
  }
});
test('every original receipt scope and target fence must match caller expectations', () => {
  for (const field of ['instanceId', 'projectId', 'organizationId', 'operationId', 'origin']) {
    const other = field === 'operationId' ? 'a465ef57-1081-4244-b68b-94e5982248ef' : field === 'origin' ? 'https://other.example' : assetId;
    expect(validateStepScreenshotCaptureOperation({ ...receipt(), [field]: other }, scope())).toBeNull();
    expect(validateStepScreenshotCaptureOperation(receipt(), { ...scope(), [field]: other })).toBeNull();
  }
  for (const change of [{ contentId: assetId }, { generation: 3 }, { stepId: assetId }, { baselineDigest: 'b'.repeat(64) }, { causalSequence: '9007199254740994' }]) {
    expect(validateStepScreenshotCaptureOperation({ ...receipt(), target: { ...target(), ...change } }, scope())).toBeNull();
    expect(validateStepScreenshotCaptureOperation(receipt(), { ...scope(), target: { ...target(), ...change } })).toBeNull();
  }
});
test('receipt rejects malformed IDs, flags, timestamp normalization and foreign authority fields', () => {
  for (const change of [{ assetId: 'bad' }, { duplicate: 0 }, { operationId: 'bad' }, { instanceId: 'bad' }, { origin: origin + '/' },
    { actorUserId: assetId }, { credential: 'secret' }, { asset: { id: assetId } }, { target: { ...target(), causalSequence: '01' } }]) expect(validateStepScreenshotCaptureOperation({ ...receipt(), ...change }, scope())).toBeNull();
  for (const createdAt of ['2026-10-08', '2026-10-08T12:34:56Z', '2026-10-08T14:34:56.789+02:00', '2026-02-30T12:34:56.789Z', '', null]) expect(validateStepScreenshotCaptureOperation({ ...receipt(), createdAt }, scope())).toBeNull();
  expect(validateStepScreenshotCaptureOperation(null, scope())).toBeNull();
});
test('receipt and nested target reject accessors, hidden fields, symbols and prototype tricks without reading getters', () => {
  let invoked = false;
  for (const malformed of [Object.create(receipt()), Object.assign(Object.create(null), receipt()), { ...receipt(), [Symbol('private')]: 1 },
    Object.defineProperty(receipt(), 'assetId', { enumerable: false }), Object.defineProperty(receipt(), 'assetId', { enumerable: true, get() { invoked = true; return assetId; } }),
    { ...receipt(), target: Object.create(target()) }, { ...receipt(), target: Object.defineProperty(target(), 'stepId', { enumerable: true, get() { invoked = true; return stepId; } }) }]) expect(validateStepScreenshotCaptureOperation(malformed, scope())).toBeNull();
  expect(invoked).toBe(false);
});
