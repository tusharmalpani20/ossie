import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createDocumentStep, decodeDraft, type DocumentDraft } from '@ossie/shared';
import { checkedStepScreenshotCaptureBearerTarget } from './step-screenshot-capture-bearer-target';
import { stepScreenshotCaptureTarget } from './step-screenshot-capture-target';
import type { CaptureReviewSource } from './capture-destination-source';
const projectId = '01K6M000000000000000000001', contentId = '01K6M000000000000000000002', stepId = '01K6M000000000000000000003';
function fixture() {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
    const blank = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
    createDocumentStep(doc, stepId, 'Empty Step', { sectionId: blank.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    const state = Y.encodeStateAsUpdate(doc), draft = decodeDraft(state) as DocumentDraft;
    const source: CaptureReviewSource = { content: { id: contentId, projectId, kind: 'document', title: 'Guide', generation: 2, revision: 9 }, schemaVersion: 1, state };
    return { source, expected: stepScreenshotCaptureTarget(draft, contentId, 2, stepId, '5') };
  } finally { doc.destroy(); }
}
const signal = () => new AbortController().signal;
test('consistent saved Document projects the original empty target and does not require its old revision', () => {
  const { source, expected } = fixture();
  expect(checkedStepScreenshotCaptureBearerTarget(source, projectId, expected, '5', signal())).toEqual(expected);
  const later = { ...source, content: { ...source.content, revision: 12 } };
  const checked = checkedStepScreenshotCaptureBearerTarget(later, projectId, expected, '5', signal());
  expect(checked).toEqual(expected); expect(checked).not.toBe(expected);
  checked.causalSequence = '0'; expect(expected.causalSequence).toBe('5');
});
test('source metadata, kind, title, schema, generation and encoded state fail closed', () => {
  const { source, expected } = fixture();
  for (const invalid of [{ ...source, schemaVersion: 2 }, { ...source, content: { ...source.content, title: 'Other title' } },
    { ...source, content: { ...source.content, projectId: stepId } }, { ...source, content: { ...source.content, id: stepId } },
    { ...source, content: { ...source.content, kind: 'demo' as const } }, { ...source, content: { ...source.content, generation: 3 } },
    { ...source, content: { ...source.content, revision: 0 } }, { ...source, state: new Uint8Array([255]) },
    { ...source, state: buildBlankDraft('demo', 'Guide', '').state }]) expect(() => checkedStepScreenshotCaptureBearerTarget(invalid, projectId, expected, '5', signal())).toThrow();
  expect(() => checkedStepScreenshotCaptureBearerTarget(source, stepId, expected, '5', signal())).toThrow();
});
test('new screenshot fence, altered baseline, nonvisible target and malformed expected descriptor cannot acquire media', () => {
  const { source, expected } = fixture();
  for (const causalSequence of ['0', '6', '9007199254740993', '01']) expect(() => checkedStepScreenshotCaptureBearerTarget(source, projectId, expected, causalSequence, signal())).toThrow();
  for (const changed of [{ ...expected, baselineDigest: 'b'.repeat(64) }, { ...expected, stepId: projectId }, { ...expected, generation: 0 },
    { ...expected, assetId: stepId }, Object.create(expected)]) expect(() => checkedStepScreenshotCaptureBearerTarget(source, projectId, changed, '5', signal())).toThrow();
  let invoked = false;
  const accessor = Object.defineProperty({ ...expected }, 'stepId', { enumerable: true, get() { invoked = true; return stepId; } });
  expect(() => checkedStepScreenshotCaptureBearerTarget(source, projectId, accessor, '5', signal())).toThrow(); expect(invoked).toBe(false);
});
test('aborted source read never returns a target, including an otherwise matching snapshot', () => {
  const { source, expected } = fixture(), controller = new AbortController(); controller.abort();
  expect(() => checkedStepScreenshotCaptureBearerTarget(source, projectId, expected, '5', controller.signal)).toThrow('interrupted');
});

test('actual encoded Step image/alt changes fail while title changes remain eligible', () => {
  const { source, expected } = fixture();
  for (const field of ['assetId', 'altText', 'title']) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, source.state);
      const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(stepId)!;
      if (field === 'assetId') block.set(field, projectId);
      if (field === 'altText') { const text = block.get(field) as Y.Text; text.insert(0, 'New description'); }
      if (field === 'title') { const text = block.get(field) as Y.Text; text.insert(0, 'Renamed '); }
      const changed = { ...source, state: Y.encodeStateAsUpdate(doc), content: { ...source.content, revision: 12 } };
      if (field === 'title') expect(checkedStepScreenshotCaptureBearerTarget(changed, projectId, expected, '5', signal())).toEqual(expected);
      else expect(() => checkedStepScreenshotCaptureBearerTarget(changed, projectId, expected, '5', signal())).toThrow();
    } finally { doc.destroy(); }
  }
});
