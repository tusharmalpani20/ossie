import { expect, test } from 'bun:test';
import { validateStepScreenshotCaptureTarget, validateStepScreenshotCaptureHint, parseStepScreenshotCaptureHint,
  validateStepScreenshotCaptureReturn, parseStepScreenshotCaptureReturn, validateStepScreenshotCaptureAttachmentDestination, type StepScreenshotCaptureHint } from './step-screenshot-capture';
const projectId = '01K6M000000000000000000001', contentId = '01K6M000000000000000000002', stepId = '01K6M000000000000000000003';
const actorUserId = '01K6M000000000000000000004', organizationId = '01K6M000000000000000000005', origin = 'https://ossie.example';
const scope = { origin, projectId, actorUserId, organizationId, contentId };
const returnScope = { origin, projectId, contentId, stepId };
const captureOperationId = 'aab876ae-e374-4c0c-9459-59e9c301b84d';
test('attachment destination copies only the original UUID and a valid asset identifier', () => {
  const input = {attachmentAssetId:stepId,captureOperationId};
  const checked=validateStepScreenshotCaptureAttachmentDestination(input,captureOperationId)!;
  expect(checked).toEqual(input);expect(checked).not.toBe(input);
  input.attachmentAssetId=actorUserId;expect(checked.attachmentAssetId).toBe(stepId);
  let getters=0;
  for(const value of [{attachmentAssetId:stepId,captureOperationId:'invalid'}, {attachmentAssetId:'invalid',captureOperationId},
    {attachmentAssetId:stepId,captureOperationId,target:{}}, Object.create(input),
    Object.defineProperty({...input},'attachmentAssetId',{enumerable:true,get(){getters++;return stepId;}})])
    expect(validateStepScreenshotCaptureAttachmentDestination(value,captureOperationId)).toBeNull();
  expect(getters).toBe(0);
});
const returned = () => ({ projectId, contentId, stepId, captureOperationId });
const returnUrl = () => `${origin}/projects/${projectId}?view=documents&contentId=${contentId}&stepId=${stepId}&captureOperationId=${captureOperationId}`;
const hint = (): StepScreenshotCaptureHint => ({ version: 1, origin, projectId, actorUserId, organizationId,
  target: { contentId, generation: 2, stepId, baselineDigest: 'a'.repeat(64), causalSequence: '9223372036854775807' } });

test('one-shot hint owns exact target fences and copies independently of input and output edits', () => {
  const input = hint(), checked = validateStepScreenshotCaptureHint(input, scope)!;
  expect(checked).toEqual(input); expect(checked).not.toBe(input); expect(checked.target).not.toBe(input.target);
  input.target.generation = 3; expect(checked.target.generation).toBe(2);
  checked.target.causalSequence = '0'; expect(input.target.causalSequence).toBe('9223372036854775807');
  expect(parseStepScreenshotCaptureHint(JSON.stringify(hint()), scope)).toEqual(hint());
  expect(validateStepScreenshotCaptureHint(hint(), { origin, projectId, actorUserId, organizationId })).toEqual(hint());
});
test('causal fence is canonical bounded bigint, digest lowercase SHA and generation a bounded integer', () => {
  const target = hint().target;
  for (const generation of [1, 1_000_000_000]) expect(validateStepScreenshotCaptureTarget({ ...target, generation })?.generation).toBe(generation);
  for (const causalSequence of ['0', '1', '9007199254740993', '9223372036854775807']) expect(validateStepScreenshotCaptureTarget({ ...target, causalSequence })?.causalSequence).toBe(causalSequence);
  for (const causalSequence of ['', '-1', '+1', '01', ' 1', '1 ', '1e2', '1.0', '9223372036854775808', '9'.repeat(1000), 0, null]) expect(validateStepScreenshotCaptureTarget({ ...target, causalSequence })).toBeNull();
  for (const generation of [0, -1, 1.5, 1000000001, NaN, Infinity, '2']) expect(validateStepScreenshotCaptureTarget({ ...target, generation })).toBeNull();
  for (const baselineDigest of ['A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), null]) expect(validateStepScreenshotCaptureTarget({ ...target, baselineDigest })).toBeNull();
  for (const field of ['contentId', 'stepId']) expect(validateStepScreenshotCaptureTarget({ ...target, [field]: 'foreign' })).toBeNull();
});
test('exact descriptors reject accessors without invoking them, hidden fields, symbols and prototypes at every boundary', () => {
  let invoked = false;
  for (const base of [hint(), hint().target, returned()]) {
    const check = (value: unknown) => 'target' in base ? validateStepScreenshotCaptureHint(value, scope) : 'generation' in base ? validateStepScreenshotCaptureTarget(value) : validateStepScreenshotCaptureReturn(value, returnScope);
    const field = Object.keys(base)[0]!;
    for (const value of [{ ...base, private: 'secret' }, Object.create(base), Object.assign(Object.create(null), base), { ...base, [Symbol('x')]: 1 },
      Object.defineProperty({ ...base }, field, { enumerable: false }), Object.defineProperty({ ...base }, field, { enumerable: true, get() { invoked = true; return undefined; } })]) expect(check(value)).toBeNull();
  }
  expect(invoked).toBe(false);
  expect(validateStepScreenshotCaptureHint({ ...hint(), target: { ...hint().target, assetId: stepId } }, scope)).toBeNull();
  for (const target of [null, [], Object.create(hint().target)]) expect(validateStepScreenshotCaptureHint({ ...hint(), target }, scope)).toBeNull();
});
test('scope and origin are exact, bounded inert strings never accept workflow fields or credential authority', () => {
  for (const field of ['origin', 'projectId', 'actorUserId', 'organizationId', 'contentId']) expect(validateStepScreenshotCaptureHint(hint(), { ...scope, [field]: field === 'origin' ? 'https://other.example' : stepId })).toBeNull();
  for (const origin of ['https://OSSIE.example', 'https://ossie.example/', 'http://ossie.example', 'https://u:p@ossie.example', 'https://ossie.example?q=x', 'invalid']) expect(validateStepScreenshotCaptureHint({ ...hint(), origin }, { ...scope, origin })).toBeNull();
  const local = 'http://127.0.0.1:3000'; expect(validateStepScreenshotCaptureHint({ ...hint(), origin: local }, { ...scope, origin: local })?.origin).toBe(local);
  for (const value of [{ ...hint(), destination: {} }, { ...hint(), version: 2 }, { ...hint(), actorUserId: 'invalid' }, null]) expect(validateStepScreenshotCaptureHint(value, scope)).toBeNull();
  for (const value of [' '.repeat(4097), '{', null, JSON.stringify({ ...hint(), credential: 'private' })]) expect(parseStepScreenshotCaptureHint(value, scope)).toBeNull();
});
test('return identifiers remain original scoped hints, not asset authority; URL grammar is exact and bounded', () => {
  const input = returned(), checked = validateStepScreenshotCaptureReturn(input, returnScope)!;
  expect(checked).toEqual(input); expect(checked).not.toBe(input); input.stepId = actorUserId; expect(checked.stepId).toBe(stepId);
  expect(parseStepScreenshotCaptureReturn(returnUrl(), returnScope)).toEqual(returned());
  for (const field of ['projectId', 'contentId', 'stepId']) expect(validateStepScreenshotCaptureReturn({ ...returned(), [field]: actorUserId }, returnScope)).toBeNull();
  for (const captureOperationId of ['invalid', '', null]) expect(validateStepScreenshotCaptureReturn({ ...returned(), captureOperationId }, returnScope)).toBeNull();
  for (const value of [returnUrl() + '&stepId=' + stepId, returnUrl() + '&assetId=' + stepId, returnUrl() + '#x', returnUrl().replace('view=documents', 'view=demos'),
    returnUrl().replace(origin, 'https://other.example'), returnUrl().replace(origin, 'https://user:password@ossie.example'), returnUrl().replace('/projects/', '/other/'),
    returnUrl().replace('/projects/', '/projects/%2e%2e/projects/'), returnUrl().replace('stepId=' + stepId, 'stepId=' + actorUserId), 'x'.repeat(4097), null]) expect(parseStepScreenshotCaptureReturn(value, returnScope)).toBeNull();
});
