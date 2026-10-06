import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import {
  buildCaptureDraft, createId, createDemoHighlight, decodeDraft,
  editDraftHighlightSave, getDraftHighlightSave,
  type DemoDraft, type DemoHighlightSave, type DemoHighlightSaveProposal,
  type DemoHighlightSaveStatus,
} from '@ossie/shared';
import { validateHighlightSaveResult } from './draft-demo-highlight-save-result';

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{
    assetId: createId(), width: 800, height: 600, instruction: 'Guide',
    altText: 'Screenshot', sourceUrl: null, click: {x: .5, y: .5},
  }]).state);
  const original = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const screen = original.chapters[0]!.screens[0]!, id = createId();
  createDemoHighlight(doc, id, {
    title: 'Original', tooltip: '  Literal tooltip  ',
    rect: {x: .1, y: .2, width: .3, height: .4},
    style: 'outline', intensity: 'low', color: 'primary',
  }, {screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null}, {});
  const before = getDraftHighlightSave(doc, id);
  const after: DemoHighlightSave = {
    title: '😀'.repeat(1000), tooltip: '😀'.repeat(4000),
    rect: {x: .2, y: .3, width: .4, height: .5},
    style: 'scrim', intensity: 'high', color: 'highlight',
  };
  editDraftHighlightSave(doc, id, after, {});
  const uuid = crypto.randomUUID();
  const proposal: DemoHighlightSaveProposal = {
    generation: 1, action: 'change', highlightId: id,
    before: structuredClone(before), after: structuredClone(after),
    expectedRevision: 3, sourceOperationId: null, expectedOperationId: null,
  };
  const value: DemoHighlightSaveStatus = {
    operation: {operationId: uuid, action: 'change', highlightId: id,
      before: structuredClone(before), after: structuredClone(after),
      sourceOperationId: null, generation: 1, revision: 4},
    content: {id: createId(), projectId: createId(), kind: 'demo', title: 'Demo', generation: 1, revision: 4},
    draft: decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,
    stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'),
  };
  return {doc, value, attempt: {id: uuid, screenId: screen.id, proposal}};
}

test('Save result preserves scalar-limit Unicode and literal six-field labels independently of caller mutation', () => {
  const f = fixture();
  try {
    const result = validateHighlightSaveResult(f.value, f.attempt, 1);
    expect(result.operation.before.tooltip).toBe('  Literal tooltip  ');
    expect(result.operation.after.title).toBe('😀'.repeat(1000));
    expect(result.operation.after.tooltip).toBe('😀'.repeat(4000));
    f.value.operation!.after.tooltip = 'Caller changed response';
    f.attempt.proposal.after.title = 'Caller changed proposal';
    expect(result.operation.after.title).toBe('😀'.repeat(1000));
    expect(result.operation.after.tooltip).toBe('😀'.repeat(4000));
  } finally {f.doc.destroy();}
});

test('Save result rejects fabricated labels, action metadata and current projections', () => {
  for (const kind of ['title','tooltip','intensity','color','shape','projection','formatted','wrong-kind'] as const) {
    const f = fixture();
    try {
      if (kind === 'title') f.value.operation!.after.title = 'Different label';
      if (kind === 'tooltip') f.value.operation!.before.tooltip = f.value.operation!.before.tooltip.trim();
      if (kind === 'intensity') f.value.operation!.after.intensity = 'medium';
      if (kind === 'color') f.value.operation!.after.color = 'primary';
      if (kind === 'shape') Object.assign(f.value.operation!, {destination: {type: 'finish'}});
      if (kind === 'projection') f.value.draft.summary = 'Forged summary';
      if (kind === 'formatted' || kind === 'wrong-kind') {
        const native = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.value.operation!.highlightId)!;
        if (kind === 'formatted') (native.get('tooltip') as Y.Text).format(0, 1, {bold: true});
        else native.set('rect', new Uint8Array([1,2,3,4]));
        f.value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');
      }
      expect(() => validateHighlightSaveResult(f.value, f.attempt, 1)).toThrow();
    } finally {f.doc.destroy();}
  }
});

test('an immutable Save receipt can belong to the prior generation, but current projection must still be strict', () => {
  const f = fixture();
  try {
    const newer = buildCaptureDraft('demo', 'Current Demo', '', [{assetId:createId(),width:640,height:480,instruction:'Current',altText:'Image',sourceUrl:null,click:{x:.4,y:.6}}]);
    f.value = {...f.value, content: {...f.value.content,generation:2,revision:1,title:'Current Demo'},
      draft: newer.canonical as DemoDraft, stateBase64: Buffer.from(newer.state).toString('base64')};
    expect(validateHighlightSaveResult(f.value,f.attempt,1).operation).toEqual(f.value.operation!);
    f.value.draft.summary = 'Wrong current projection';
    expect(() => validateHighlightSaveResult(f.value,f.attempt,1)).toThrow();
  } finally {f.doc.destroy();}
});
