import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { canonicalAttachmentBaseline, type DocumentDraft, type DocumentStep } from '@ossie/shared';
import { stepScreenshotCaptureTarget, assertMatchingStepScreenshotCaptureTarget } from './step-screenshot-capture-target';
const contentId = '01K6M000000000000000000001', stepId = '01K6M000000000000000000002', sectionId = '01K6M000000000000000000003';
function draft(): DocumentDraft {
  const step: DocumentStep = { id: stepId, type: 'step', title: 'Existing title', body: { type: 'doc', content: [{ type: 'paragraph', content: [] }] },
    sourceUrl: 'https://example.test/source', assetId: null, altText: 'Existing description', annotations: [] };
  return { schemaVersion: 1, kind: 'document', title: 'Guide', summary: '', locale: 'en', cover: null, icon: null, tags: [], sections: [{ id: sectionId, title: 'Start', blocks: [step] }] };
}
test('trusted empty-Step target uses the existing attachment baseline and owns only bounded original fences', () => {
  const input = draft(), target = stepScreenshotCaptureTarget(input, contentId, 2, stepId, '9007199254740993');
  expect(target).toEqual({ contentId, generation: 2, stepId, causalSequence: '9007199254740993',
    baselineDigest: createHash('sha256').update(canonicalAttachmentBaseline({ assetId: null, annotations: [], altText: 'Existing description', decorative: false })).digest('hex') });
  (input.sections[0]!.blocks[0] as DocumentStep).altText = 'Changed';
  expect(target.baselineDigest).not.toBe(stepScreenshotCaptureTarget(input, contentId, 2, stepId, '9007199254740993').baselineDigest);
  expect(Object.keys(target).sort()).toEqual(['baselineDigest', 'causalSequence', 'contentId', 'generation', 'stepId']);
});
test('visible empty Step required; missing, wrong-kind and already imaged targets fail closed', () => {
  const input = draft();
  expect(() => stepScreenshotCaptureTarget(input, contentId, 1, sectionId, '0')).toThrow();
  input.sections[0]!.blocks = [{ id: stepId, type: 'header', title: 'Header' }];
  expect(() => stepScreenshotCaptureTarget(input, contentId, 1, stepId, '0')).toThrow();
  const imaged = draft(); (imaged.sections[0]!.blocks[0] as DocumentStep).assetId = sectionId;
  expect(() => stepScreenshotCaptureTarget(imaged, contentId, 1, stepId, '0')).toThrow('already has a screenshot');
  for (const sequence of ['01', '-1', '9223372036854775808']) expect(() => stepScreenshotCaptureTarget(draft(), contentId, 1, stepId, sequence)).toThrow();
});
test('equal projection with changed causal fence cannot revive an intent, including the same actor', () => {
  const expected = { contentId, generation: 1, stepId, baselineDigest: 'a'.repeat(64), causalSequence: '2' };
  expect(() => assertMatchingStepScreenshotCaptureTarget({ ...expected }, expected)).not.toThrow();
  for (const causalSequence of ['0', '3', '9007199254740993']) expect(() => assertMatchingStepScreenshotCaptureTarget({ ...expected, causalSequence }, expected)).toThrow('changed');
  for (const change of [{ generation: 2 }, { contentId: sectionId }, { stepId: sectionId }, { baselineDigest: 'b'.repeat(64) }]) expect(() => assertMatchingStepScreenshotCaptureTarget({ ...expected, ...change }, expected)).toThrow('changed');
  expect(() => assertMatchingStepScreenshotCaptureTarget({ ...expected, causalSequence: '01' }, expected)).toThrow();
});
test('unrelated prose, title, source and order do not alter the screenshot-only intent', () => {
  const original = draft(), expected = stepScreenshotCaptureTarget(original, contentId, 1, stepId, '0');
  const changed = draft(), step = changed.sections[0]!.blocks[0] as DocumentStep;
  step.title = 'New title'; step.sourceUrl = null; step.body.content[0] = { type: 'paragraph', content: [{ type: 'text', text: 'Unrelated prose' }] };
  changed.sections[0]!.blocks.unshift({ id: sectionId, type: 'divider' });
  expect(stepScreenshotCaptureTarget(changed, contentId, 1, stepId, '0')).toEqual(expected);
  expect(() => assertMatchingStepScreenshotCaptureTarget(stepScreenshotCaptureTarget(changed, contentId, 1, stepId, '0'), expected)).not.toThrow();
});
