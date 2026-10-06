import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, deleteDemoGuide, restoreDemoGuide, demoGuideRecords, initialDemoGuide, getDraftGuideAppearance, getDraftGuideAppearanceMap, editDraftGuideAppearance, createDemoChapter, deleteDemoChapter, deleteDemoScreen } from './index';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }]).state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== 'demo') throw Error();
    const screen = draft.chapters[0]!.screens[0]!, guide = requireGuide(screen.overlays[0]!), map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guide.id)!;
    return { doc, screen, guide, map, draft: () => decodeDraft(Y.encodeStateAsUpdate(doc)), gap: { screenId: screen.id, previousGuideId: null, nextGuideId: null } };
}
test('legacy Guide bytes remain exact while nondefault appearance appends to the canonical payload and deletion retains it', () => {
    const f = fixture();
    try {
        const legacy = JSON.stringify({ id: f.guide.id, type: 'guide', title: 'Guide', body: '', accessibleText: 'Guide', point: { x: .25, y: .5 }, trigger: 'click', enabled: true, destination: { type: 'finish' } });
        const types = [f.map, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => f.map.get(k))];
        expect(JSON.stringify(f.guide)).toBe(legacy);
        expect(JSON.stringify(initialDemoGuide(f.guide.id, { title: f.guide.title, accessibleText: f.guide.accessibleText, point: f.guide.point, destination: f.guide.destination }))).toBe(legacy);
        f.map.set('bubblePlacement', 'left'); f.map.set('pointerVisible', false);
        const expected = { ...f.guide, appearance: { placement: 'left' as const, pointerVisible: false } };
        expect(JSON.stringify(demoGuideRecords(f.doc)[0]!.guide)).toBe(JSON.stringify(expected));
        expect(deleteDemoGuide(f.doc, f.guide.id, f.gap, {}).guide).toEqual(expected);
        restoreDemoGuide(f.doc, f.guide.id, f.gap, {});
        expect(demoGuideRecords(f.doc)[0]!.guide).toEqual(expected);
        expect([f.map, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => f.map.get(k))]).toEqual(types);
        f.map.delete('bubblePlacement'); f.map.delete('pointerVisible');
        expect(JSON.stringify(demoGuideRecords(f.doc)[0]!.guide)).toBe(legacy);
    } finally { f.doc.destroy(); }
});
test('appearance helper changes only differing scalars, restores absent defaults and preserves retained containers', () => {
    const f = fixture();
    try {
        expect(getDraftGuideAppearanceMap(f.doc, f.guide.id)).toBe(f.map);
        expect(getDraftGuideAppearance(f.doc, f.guide.id)).toEqual({ placement: 'auto', pointerVisible: true });
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(editDraftGuideAppearance(f.doc, f.guide.id, { placement: 'auto', pointerVisible: true }, {})).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        expect(editDraftGuideAppearance(f.doc, f.guide.id, { placement: 'right', pointerVisible: true }, {})).toBe(true);
        expect(f.map.has('pointerVisible')).toBe(false);
        const placementItem = f.map._map.get('bubblePlacement')!.id;
        editDraftGuideAppearance(f.doc, f.guide.id, { placement: 'right', pointerVisible: false }, {});
        expect(f.map._map.get('bubblePlacement')!.id).toEqual(placementItem);
        expect(getDraftGuideAppearance(f.doc, f.guide.id)).toEqual({ placement: 'right', pointerVisible: false });
        editDraftGuideAppearance(f.doc, f.guide.id, { placement: 'auto', pointerVisible: true }, {});
        expect(f.map.has('bubblePlacement')).toBe(false); expect(f.map.has('pointerVisible')).toBe(false);
        expect(demoGuideRecords(f.doc)[0]!.guide).toEqual(f.guide);
    } finally { f.doc.destroy(); }
});
test.each(['guide', 'screen', 'chapter'])('appearance helpers reject hidden %s before mutation', kind => {
    const f = fixture();
    try {
        if (kind === 'guide') deleteDemoGuide(f.doc, f.guide.id, f.gap, {});
        else if (kind === 'screen') deleteDemoScreen(f.doc, f.screen.id, { chapterId: (f.draft() as import('./draft-types').DemoDraft).chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
        else { const chapter = (f.draft() as import('./draft-types').DemoDraft).chapters[0]!.id, other = createId(); createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: chapter, nextChapterId: null }, {}); deleteDemoChapter(f.doc, chapter, { previousChapterId: null, nextChapterId: other }, {}); }
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => getDraftGuideAppearance(f.doc, f.guide.id)).toThrow();
        expect(() => editDraftGuideAppearance(f.doc, f.guide.id, { placement: 'bottom', pointerVisible: false }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
test.each([{}, { placement: 'left' }, { placement: 'invalid', pointerVisible: true }, { placement: 'auto', pointerVisible: 'false' }, { placement: 'auto', pointerVisible: true, color: 'purple' }])('invalid appearance proposals cannot mutate native state: %j', value => {
    const f = fixture();
    try { const before = Y.encodeStateAsUpdate(f.doc); expect(() => editDraftGuideAppearance(f.doc, f.guide.id, value as never, {})).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    finally { f.doc.destroy(); }
});
test.each([['bubblePlacement', 'auto'], ['bubblePlacement', 'diagonal'], ['bubblePlacement', 4], ['pointerVisible', true], ['pointerVisible', 'false'], ['appearance', { placement: 'left', pointerVisible: false }]])('strict appearance storage rejects %s=%s', (key, value) => {
    const f = fixture();
    try { f.map.set(key as string, value); expect(() => f.draft()).toThrow(); }
    finally { f.doc.destroy(); }
});
