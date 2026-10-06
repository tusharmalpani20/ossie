import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, createId, createDemoHighlight, createDocumentGif, createDocumentStep, removeDocumentSection, createDocumentSection, decodeDraft, validateContentDuplicateReview, type DocumentDraft } from '@ossie/shared';
import { duplicateSource, duplicateMedia } from './content-duplication-source';
import type { LockedCollaborationDraft } from './collaboration-store';
const row = (state: Uint8Array, kind: 'document' | 'demo'): LockedCollaborationDraft => ({ encoded_state: state, kind, organization_id: createId(), project_id: createId(), generation: 2, revision: 7, schema_version: 1, draft_generation: 2, draft_revision: 7 });

test('saved-source review counts visible content and distinct originals without importing hidden units', () => {
  const doc = new Y.Doc(), sourceId = createId(), assetId = createId();
  try {
    Y.applyUpdate(doc, buildCaptureDraft('document', 'Saved', '', [{ assetId, width: 800, height: 600, instruction: 'Step', altText: 'Image', sourceUrl: null, click: { x: .2, y: .3 } }]).state);
    const initial = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, section = initial.sections[0]!;
    const gifId = createId();
    createDocumentGif(doc, gifId, { assetId, altText: 'GIF' }, { sectionId: section.id, previousBlockId: section.blocks[0]!.id, nextBlockId: null }, {});
    const hidden = createId(); createDocumentSection(doc, hidden, 'Hidden', { previousSectionId: section.id, nextSectionId: null }, {});
    const hiddenStepId = createId();
    createDocumentStep(doc, hiddenStepId, 'Hidden Step', { sectionId: hidden, previousBlockId: null, nextBlockId: null }, {});
    const hiddenStep = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(hiddenStepId)!;
    hiddenStep.set('assetId', createId());
    (hiddenStep.get('altText') as Y.Text).insert(0, 'Hidden original');
    removeDocumentSection(doc, hidden, { previousSectionId: section.id, nextSectionId: null }, {});
    const source = row(Y.encodeStateAsUpdate(doc), 'document'), result = duplicateSource(source, sourceId);
    expect(result.review).toMatchObject({ sourceContentId: sourceId, kind: 'document', generation: 2, revision: 7, sourceTitle: 'Saved', counts: { sections: 1, blocks: 2, steps: 1 }, mediaCount: 1 });
    expect(duplicateMedia(result.draft)).toEqual([{ id: assetId, gif: true, dimensions: [] }]);
    expect(result.review.sourceDigest).toMatch(/^[0-9a-f]{64}$/);
    const root = doc.getMap('draft'), title = root.get('title') as Y.Text; title.insert(title.length, ' changed');
    expect(duplicateSource(row(Y.encodeStateAsUpdate(doc), 'document'), sourceId).review.sourceDigest).not.toBe(result.review.sourceDigest);
  } finally { doc.destroy(); }
});

test('Demo originals retain every recorded dimension requirement even when Screens share one file', () => {
  const assetId = createId(), source = buildCaptureDraft('demo', 'Demo', '', [800, 900].map(width => ({ assetId, width, height: 600, instruction: 'Screen', altText: 'Image', sourceUrl: null, click: { x: .2, y: .3 } })));
  const result = duplicateSource(row(source.state, 'demo'), createId());
  expect(result.review.counts).toEqual({ chapters: 1, screens: 2, guides: 2 });
  expect(result.review.mediaCount).toBe(1);
  expect(duplicateMedia(result.draft)).toEqual([{ id: assetId, gif: false, dimensions: [{ width: 800, height: 600 }, { width: 900, height: 600 }] }]);
});

test('inconsistent kind/schema/generation/revision metadata cannot become a saved-source review', () => {
  const source = row(buildBlankDraft('document', 'Empty', '').state, 'document');
  for (const patch of [{ kind: 'demo' }, { schema_version: 2 }, { draft_generation: 1 }, { draft_revision: 6 }] as Partial<LockedCollaborationDraft>[])
    expect(() => duplicateSource({ ...source, ...patch }, createId())).toThrow('Review the current saved Draft');
});

test('mixed Demo source review names visible CTAs without counting them as Guides',()=>{
  const doc=new Y.Doc();
  try {
    Y.applyUpdate(doc,buildCaptureDraft('demo','Mixed','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.2,y:.3}}]).state);
    const root=doc.getMap('draft'),screen=[...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!,id=createId();
    (root.get('overlays') as Y.Map<Y.Map<unknown>>).set(id,new Y.Map<unknown>([['id',id],['type','cta'],['title',new Y.Text('Continue')],['accessibleText',new Y.Text('Continue reading')],['rect',new Y.Map<unknown>([['x',.1],['y',.2],['width',.3],['height',.1]])],['trigger','click'],['enabled',true],['destination',new Y.Map<unknown>([['type','finish']])],['style','primary'],['screenId',screen.get('id')],['deleted',false]]));
    (screen.get('overlayOrder') as Y.Array<string>).push([id]);
    const result=duplicateSource(row(Y.encodeStateAsUpdate(doc),'demo'),createId());
    expect(result.review.counts).toEqual({chapters:1,screens:1,guides:1,ctas:1});
    const parsed=validateContentDuplicateReview(result.review);
    if(!parsed)throw Error('Expected valid mixed Demo review');
    expect(result.review).toEqual(parsed);
    expect(result.review.mediaCount).toBe(1);
  }finally{doc.destroy();}
});

test('saved-source review counts only visible Highlights and keeps original media requirements', () => {
  const doc = new Y.Doc(), assetId = createId();
  try {
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Explained', '', [{ assetId, width: 800, height: 600, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .2, y: .3 } }]).state);
    const root = doc.getMap('draft'), screen = [...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!;
    const order = screen.get('overlayOrder') as Y.Array<string>, visibleId = createId(), hiddenId = createId();
    const input = { title: 'Target', tooltip: 'Explanation', rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'outline' as const, intensity: 'medium' as const, color: 'highlight' as const };
    createDemoHighlight(doc, visibleId, input, { screenId: screen.get('id') as string, previousOverlayId: order.get(0), nextOverlayId: null }, {});
    createDemoHighlight(doc, hiddenId, input, { screenId: screen.get('id') as string, previousOverlayId: visibleId, nextOverlayId: null }, {});
    order.delete(2, 1);
    (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(hiddenId)!.set('deleted', true);
    const result = duplicateSource(row(Y.encodeStateAsUpdate(doc), 'demo'), createId());
    expect(result.review.counts).toEqual({ chapters: 1, screens: 1, guides: 1, highlights: 1 });
    const parsed = validateContentDuplicateReview(result.review);
    if (!parsed) throw Error('Expected valid Highlight review');
    expect(result.review).toEqual(parsed);
    expect(result.review.mediaCount).toBe(1);
    expect(duplicateMedia(result.draft)).toEqual([{ id: assetId, gif: false, dimensions: [{ width: 800, height: 600 }] }]);
  } finally { doc.destroy(); }
});
