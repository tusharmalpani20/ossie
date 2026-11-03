import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { removeDemoTextNote, restoreDemoTextNote } from './index';
import { DRAFT_MAX_STATE_BYTES, materializeDraft } from './draft-validation';
import { buildCaptureDraft, createId, createDemoTextNote, createDemoCta, createDemoHighlight, deleteDemoScreen, deleteDemoChapter, createDemoChapter, type DemoTextNotePlacement } from './index';
function lifecycle() { return { remove: removeDemoTextNote, restore: restoreDemoTextNote }; }
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const root = doc.getMap('draft'), [screenId, screen] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, order = screen.get('overlayOrder') as Y.Array<string>, guideId = order.get(0), id = createId();
    createDemoTextNote(doc, id, { title: 'Caption', rect: { x: .1, y: .2, width: .4, height: .3 } }, { screenId, previousOverlayId: guideId, nextOverlayId: null }, {});
    const ctaId = createId(), highlightId = createId();
    createDemoCta(doc, ctaId, { title: 'Finish', accessibleText: 'Finish Demo', rect: { x: .5, y: .5, width: .2, height: .2 }, style: 'neutral', destination: { type: 'finish' } }, { screenId, previousOverlayId: id, nextOverlayId: null }, {});
    createDemoHighlight(doc, highlightId, { title: 'Target', tooltip: '', rect: { x: .1, y: .1, width: .2, height: .2 }, style: 'outline', intensity: 'medium', color: 'primary' }, { screenId, previousOverlayId: ctaId, nextOverlayId: null }, {});
    const map = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, body = map.get('body') as Y.XmlFragment, paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
    // Retained rich-body lifecycle coverage stays explicit despite Markdown creation defaults.
    body.delete(0,body.length);body.insert(0,[paragraph]); text.insert(0, '<script>literal peer caption</script>', { bold: {} }); paragraph.insert(0, [text]);
    const title = map.get('title') as Y.Text; title.insert(0, ' '); title.insert(title.length, ' ');
    return { doc, root, screenId, screen, order, guideId, ctaId, highlightId, id, map, body, paragraph, text, placement: { screenId, previousOverlayId: guideId, nextOverlayId: ctaId } };
}
test('retained note remove/restore preserves exact rich literals, mixed order and all native identities', () => {
    const actions = lifecycle(), f = fixture();
    try {
        const before = materializeDraft(f.doc), identities = [f.map, f.map.get('title'), f.body, f.paragraph, f.text, f.map.get('rect')];
        const removed = actions.remove(f.doc, f.id, f.placement, {});
        expect(removed).toMatchObject({ note: { id: f.id, type: 'text', title: ' Caption ', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '<script>literal peer caption</script>', marks: [{ type: 'bold' }] }] }] } }, placement: f.placement });
        expect(f.order.toArray()).toEqual([f.guideId, f.ctaId, f.highlightId]); expect(f.map.get('deleted')).toBe(true); expect(f.map.get('screenId')).toBe(f.screenId);
        expect(actions.restore(f.doc, f.id, f.placement, {})).toEqual(removed);
        expect(materializeDraft(f.doc)).toEqual(before);
        const retained = (f.root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!;
        const retainedBody = retained.get('body') as Y.XmlFragment;
        [retained, retained.get('title'), retainedBody, retainedBody.get(0), (retainedBody.get(0) as Y.XmlElement).get(0), retained.get('rect')].forEach((native, index) => expect(native).toBe(identities[index]));
        actions.remove(f.doc, f.id, f.placement, {}); actions.restore(f.doc, f.id, f.placement, {});
        expect(materializeDraft(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
test('note lifecycle refuses wrong Overlay types, stale mixed gaps and hidden parents atomically', () => {
    const actions = lifecycle(), f = fixture();
    try {
        for (const id of [f.guideId, f.ctaId, f.highlightId]) {
            const before = Y.encodeStateAsUpdate(f.doc); expect(() => actions.remove(f.doc, id, f.placement, {})).toThrow(); expect(() => actions.restore(f.doc, id, f.placement, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        }
        let before = Y.encodeStateAsUpdate(f.doc);
        expect(() => actions.remove(f.doc, f.id, { ...f.placement, nextOverlayId: f.highlightId }, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        actions.remove(f.doc, f.id, f.placement, {}); before = Y.encodeStateAsUpdate(f.doc);
        expect(() => actions.restore(f.doc, f.id, { ...f.placement, previousOverlayId: f.highlightId }, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        const draft = materializeDraft(f.doc); if (draft.kind !== 'demo') throw Error('Demo required');
        deleteDemoScreen(f.doc, f.screenId, { chapterId: draft.chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {}); before = Y.encodeStateAsUpdate(f.doc);
        expect(() => actions.restore(f.doc, f.id, f.placement, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
test('malformed retained note ownership or XML is never restored and never causes additional mutation', () => {
    const actions = lifecycle();
    for (const mutate of [(f: ReturnType<typeof fixture>) => f.map.set('screenId', createId()), (f: ReturnType<typeof fixture>) => (f.map.get('rect') as Y.Map<unknown>).set('width', Infinity), (f: ReturnType<typeof fixture>) => f.paragraph.setAttribute('onclick', 'unsafe')]) {
        const f = fixture();
        try { actions.remove(f.doc, f.id, f.placement, {}); mutate(f); const before = Y.encodeStateAsUpdate(f.doc); expect(() => actions.restore(f.doc, f.id, f.placement, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); } finally { f.doc.destroy(); }
    }
});
test('note lifecycle scratch preflight rejects retained encoded overflow before writing live flags or membership', () => {
    const actions = lifecycle(), f = fixture(); let padded: Y.Doc | undefined;
    try {
        const source = Y.encodeStateAsUpdate(f.doc); let size = DRAFT_MAX_STATE_BYTES - source.byteLength;
        for (let i = 0; i < 5; i++) {
            padded?.destroy(); padded = new Y.Doc({ gc: false }); Y.applyUpdate(padded, source); padded.clientID = f.doc.clientID;
            const summary = padded.getMap('draft').get('summary') as Y.Text; summary.insert(0, 'x'.repeat(size)); summary.delete(0, size);
            const difference = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(padded).byteLength; if (!difference) break; size += difference;
        }
        const before = Y.encodeStateAsUpdate(padded!); expect(before.byteLength).toBe(DRAFT_MAX_STATE_BYTES); expect(() => materializeDraft(padded!)).not.toThrow();
        expect(() => actions.remove(padded!, f.id, f.placement, {})).toThrow(); expect(Y.encodeStateAsUpdate(padded!)).toEqual(before);
    } finally { padded?.destroy(); f.doc.destroy(); }
});


test('hidden Chapter ownership prevents retained note restore without rewriting parent or child state', () => {
    const f = fixture();
    try {
        removeDemoTextNote(f.doc, f.id, f.placement, {});
        const draft = materializeDraft(f.doc); if (draft.kind !== 'demo') throw Error('Demo required');
        const next = createId(); createDemoChapter(f.doc, next, { title: 'Retained visible Chapter' }, { previousChapterId: draft.chapters[0]!.id, nextChapterId: null }, {});
        deleteDemoChapter(f.doc, draft.chapters[0]!.id, { previousChapterId: null, nextChapterId: next }, {});
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => restoreDemoTextNote(f.doc, f.id, f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally { f.doc.destroy(); }
});
