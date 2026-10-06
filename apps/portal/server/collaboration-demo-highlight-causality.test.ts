import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft, createDemoScreen, createDemoGuide, createDemoHighlight, removeDemoHighlight, restoreDemoHighlight, createDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, editDraftLabel, editDraftGuidePoint, moveDemoScreen, moveDemoChapter } from '@ossie/shared';
import { changedDemoHighlights } from './collaboration-demo-highlight-causality';

const saved = (doc: Y.Doc) => ({ state: Y.encodeStateAsUpdate(doc) });
function fixture(withHighlight = true) {
    const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const root = doc.getMap('draft'), chapterId = [...(root.get('chapters') as Y.Map<unknown>).keys()][0]!;
    const screenId = createId(), guideId = createId(), id = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId, previousScreenId: null, nextScreenId: null }, {});
    createDemoGuide(doc, guideId, { title: 'Guide', accessibleText: 'Target', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId, previousGuideId: null, nextGuideId: null }, {});
    const placement = { screenId, previousOverlayId: guideId, nextOverlayId: null };
    const add = () => createDemoHighlight(doc, id, { title: 'Invitation target', tooltip: 'Select invitation', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'outline', intensity:'medium',color:'primary' }, placement, {});
    if (withHighlight) add();
    const overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
    return { doc, root, chapterId, screenId, guideId, id, placement, add, overlays, screen, highlight: () => overlays.get(id)! };
}
test('creating a Highlight records its own effect, while existing mixed Guides are independent', () => {
    const f = fixture(false);
    try { const before = saved(f.doc); f.add(); expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]); }
    finally { f.doc.destroy(); }
});
test('hide and restore preserve Highlight payload but each records a causal effect', () => {
    const f = fixture();
    try {
        const payload = f.highlight().toJSON(), native = f.highlight(), rect = native.get('rect');
        let before = saved(f.doc); removeDemoHighlight(f.doc, f.id, f.placement, {});
        expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]);
        before = saved(f.doc); restoreDemoHighlight(f.doc, f.id, f.placement, {});
        expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]);
        expect(f.highlight()).toBe(native); expect(f.highlight().get('rect')).toBe(rect); expect(f.highlight().toJSON()).toEqual(payload);
    } finally { f.doc.destroy(); }
});
test.each(['title', 'tooltip', 'style', 'intensity', 'color', 'rect', 'enabled', 'screenId', 'deleted', 'id', 'type', 'text-map', 'rect-map', 'highlight-map', 'membership'])('canonical-equal Highlight %s native roundtrip fences its history', kind => {
    const f = fixture();
    try {
        const before = saved(f.doc), highlight = f.highlight();
        f.doc.transact(() => {
            if (kind === 'title' || kind === 'tooltip') {
                const text = highlight.get(kind) as Y.Text, value = text.toString(); text.delete(0, text.length); text.insert(0, value);
            } else if (kind === 'rect') { const rect = highlight.get('rect') as Y.Map<number>; rect.set('x', .4); rect.set('x', .2); }
            else if (kind === 'text-map') highlight.set('title', new Y.Text((highlight.get('title') as Y.Text).toString()));
            else if (kind === 'rect-map') { const key = 'rect'; highlight.set(key, (highlight.get(key) as Y.Map<unknown>).clone()); }
            else if (kind === 'highlight-map') f.overlays.set(f.id, highlight.clone());
            else if (kind === 'membership') { const order = f.screen.get('overlayOrder') as Y.Array<string>, index = order.toArray().indexOf(f.id); order.delete(index, 1); order.insert(index, [f.id]); }
            else highlight.set(kind, highlight.get(kind));
        });
        const after = saved(f.doc); expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state)); expect(changedDemoHighlights(before, after)).toEqual([f.id]);
    } finally { f.doc.destroy(); }
});
test.each(['assetId', 'width', 'height', 'fit', 'crop', 'order', 'screen-map'])('canonical-equal source Screen %s changes fence Highlight history', kind => {
    const f = fixture();
    try {
        const before = saved(f.doc);
        if (kind === 'crop') { f.screen.set('crop', { x: .1, y: .1, width: .8, height: .8 }); f.screen.delete('crop'); }
        else if (kind === 'order') f.screen.set('overlayOrder', (f.screen.get('overlayOrder') as Y.Array<string>).clone());
        else if (kind === 'screen-map') (f.root.get('screens') as Y.Map<Y.Map<unknown>>).set(f.screenId, f.screen.clone());
        else f.screen.set(kind, f.screen.get(kind));
        const after = saved(f.doc); expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state)); expect(changedDemoHighlights(before, after)).toEqual([f.id]);
    } finally { f.doc.destroy(); }
});
test('hidden Highlight edits and whole Chapter hide/restore remain causal', () => {
    const f = fixture();
    try {
        removeDemoHighlight(f.doc, f.id, f.placement, {});
        let before = saved(f.doc); f.highlight().set('style', 'outline'); expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]);
        const other = createId(); createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapterId, nextChapterId: null }, {});
        before = saved(f.doc); deleteDemoChapter(f.doc, f.chapterId, { previousChapterId: null, nextChapterId: other }, {});
        expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]);
        expect(() => restoreDemoHighlight(f.doc, f.id, f.placement, {})).toThrow();
        before = saved(f.doc); restoreDeletedDemoChapter(f.doc, f.chapterId, { previousChapterId: null, nextChapterId: other }, {});
        expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]);
    } finally { f.doc.destroy(); }
});
test('peer sibling edits/order, parent prose, Chapter position and cross-Chapter Screen moves are harmless', () => {
    const f = fixture();
    try {
        const other = createId(); createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapterId, nextChapterId: null }, {});
        const before = saved(f.doc);
        editDraftLabel(f.doc, { type: 'screen', id: f.screenId, field: 'title' }, 'Peer title', {});
        editDraftLabel(f.doc, { type: 'screen', id: f.screenId, field: 'altText' }, 'Peer image prose', {});
        editDraftLabel(f.doc, { type: 'chapter', id: f.chapterId, field: 'title' }, 'Peer Chapter prose', {});
        editDraftLabel(f.doc, { type: 'guide', id: f.guideId, field: 'body' }, 'Peer body', {});
        editDraftGuidePoint(f.doc, f.guideId, { x: .8, y: .9 }, {});
        const order = f.screen.get('overlayOrder') as Y.Array<string>; order.delete(0, 1); order.insert(1, [f.guideId]);
        moveDemoChapter(f.doc, { chapterId: f.chapterId, from: { previousChapterId: null, nextChapterId: other }, to: { previousChapterId: other, nextChapterId: null } }, {});
        moveDemoScreen(f.doc, { screenId: f.screenId, from: { chapterId: f.chapterId, previousScreenId: null, nextScreenId: null }, to: { chapterId: other, previousScreenId: null, nextScreenId: null } }, {});
        expect(changedDemoHighlights(before, saved(f.doc))).toEqual([]);
    } finally { f.doc.destroy(); }
});
test('only the edited sibling Highlight is causal', () => {
    const f = fixture();
    try {
        const sibling = createId(); createDemoHighlight(f.doc, sibling, {title:'Sibling',tooltip:'Sibling target',rect:{x:.1,y:.1,width:.2,height:.1},style:'scrim',intensity:'low',color:'highlight'}, { screenId: f.screenId, previousOverlayId: f.id, nextOverlayId: null }, {});
        const before = saved(f.doc); f.overlays.get(sibling)!.set('style', 'scrim'); expect(changedDemoHighlights(before, saved(f.doc))).toEqual([sibling]);
    } finally { f.doc.destroy(); }
});
test('a temporary Highlight label insertion remains a native effect despite equal visible text', () => {
    const f = fixture();
    try { const before = saved(f.doc), text = f.highlight().get('title') as Y.Text; text.insert(2, 'temporary'); text.delete(2, 9); expect(changedDemoHighlights(before, saved(f.doc))).toEqual([f.id]); }
    finally { f.doc.destroy(); }
});
test('Document updates have no Highlight effects', () => {
    const doc = new Y.Doc();
    try { Y.applyUpdate(doc, buildBlankDraft('document', 'Document', '').state); const before = saved(doc); (doc.getMap('draft').get('title') as Y.Text).insert(0, 'Peer '); expect(changedDemoHighlights(before, saved(doc))).toEqual([]); }
    finally { doc.destroy(); }
});
test('sibling insertion outside the immutable gap and native Guide labels preserve a valid own hide',()=>{
 const f=fixture();try{
  const before=saved(f.doc),sibling=createId();
  createDemoGuide(f.doc,sibling,{title:'Earlier sibling',accessibleText:'Earlier target',point:{x:.1,y:.1},destination:{type:'finish'}},{screenId:f.screenId,previousGuideId:null,nextGuideId:f.guideId},{});
  editDraftLabel(f.doc,{type:'guide',id:f.guideId,field:'body'},'Independent peer body',{});
  expect(changedDemoHighlights(before,saved(f.doc))).toEqual([]);
  expect(removeDemoHighlight(f.doc,f.id,f.placement,{}).highlight.id).toBe(f.id);
  expect((f.overlays.get(f.guideId)!.get('body') as Y.Text).toString()).toBe('Independent peer body');
 }finally{f.doc.destroy();}
});
