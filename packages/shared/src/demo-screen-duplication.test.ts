import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoGuide, deleteDemoGuide, deleteDemoScreen, demoScreenPlacement } from './index';
import { copiedDemoScreen, duplicateDemoScreen } from './demo-screen-duplication';
import type { DemoDraft, DemoGuideDestination, DemoScreen } from './draft-types';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .75 } }]).state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const source = draft().chapters[0]!.screens[0]!, chapterId = draft().chapters[0]!.id;
    if ('cardKind' in source) throw Error('Expected screenshot');
    const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, guides = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const placement = { chapterId, previousScreenId: source.id, nextScreenId: null };
    return { doc, draft, source, screens, guides, placement };
}
function writeText(map: Y.Map<unknown>, key: string, value: string) { const text = map.get(key) as Y.Text; text.delete(0, text.length); text.insert(0, value); }
test('duplication copies exact payload into independent managed native containers and remaps only self destinations', () => {
    const f = fixture();
    try {
        const sourceMap = f.screens.get(f.source.id)!, first = f.guides.get(requireGuide(f.source.overlays[0]!).id)!;
        writeText(sourceMap, 'title', '  Résumé 🐙  '); writeText(sourceMap, 'altText', '  Original image  ');
        writeText(first, 'title', '  Click 🐙  '); writeText(first, 'accessibleText', '  Read this  ');
        first.set('body', new Y.Text('  First line\nSecond line 🐙  ')); first.set('bubblePlacement', 'left'); first.set('pointerVisible', false);
        first.set('destination', new Y.Map([['type', 'screen'], ['screenId', f.source.id]]));
        const destinations: DemoGuideDestination[] = [{ type: 'screen', screenId: createId() }, { type: 'chapter', chapterId: createId() }, { type: 'url', url: 'https://example.com/path?q=1#target' }, { type: 'next' }, { type: 'finish' }];
        let previous = requireGuide(f.source.overlays[0]!).id;
        for (const destination of destinations) {
            const id = createId(); createDemoGuide(f.doc, id, { title: 'Other', accessibleText: 'Other', point: { x: 0, y: 1 }, destination }, { screenId: f.source.id, previousGuideId: previous, nextGuideId: null }, {}); previous = id;
        }
        const original = f.draft().chapters[0]!.screens[0]!, newId = createId(), ids = original.overlays.map(() => createId());
        if ('cardKind' in original) throw Error('Expected screenshot');
        const result = duplicateDemoScreen(f.doc, newId, original.id, ids, f.placement, {});
        const expected: DemoScreen = { ...original, id: newId, overlays: original.overlays.map((g, i) => {if(g.type!=="guide")throw Error("Guide required");return ({ ...g, id: ids[i]!, destination: i === 0 ? { type: 'screen' as const, screenId: newId } : g.destination });}) };
        expect(result).toEqual({ screen: expected, placement: f.placement });
        expect(f.draft().chapters[0]!.screens).toEqual([original, expected]);
        const copy = f.screens.get(newId)!;
        expect(copy.get('deleted')).toBe(false);
        for (const field of ['title', 'altText', 'overlayOrder']) expect(copy.get(field)).not.toBe(sourceMap.get(field));
        for (let i = 0; i < ids.length; i++) {
            const guide = f.guides.get(ids[i]!)!, source = f.guides.get(requireGuide(original.overlays[i]!).id)!;
            expect(guide.get('screenId')).toBe(newId); expect(guide.get('deleted')).toBe(false);
            for (const field of ['title', 'body', 'accessibleText', 'point', 'destination']) { expect(guide.get(field)).toBeInstanceOf(Y.AbstractType); expect(guide.get(field)).not.toBe(source.get(field)); }
        }
        expect(f.guides.get(ids[1]!)!.has('bubblePlacement')).toBe(false); expect(f.guides.get(ids[1]!)!.has('pointerVisible')).toBe(false);
        writeText(sourceMap, 'title', 'Later source'); writeText(first, 'body', 'Later body');
        deleteDemoScreen(f.doc, original.id, demoScreenPlacement(f.draft(), original.id), {});
        expect(f.draft().chapters[0]!.screens).toEqual([expected]);
    } finally { f.doc.destroy(); }
});
test('independently hidden Guides are excluded and an empty visible Screen copies without invented Guides', () => {
    const f = fixture();
    try {
        deleteDemoGuide(f.doc, requireGuide(f.source.overlays[0]!).id, { screenId: f.source.id, previousGuideId: null, nextGuideId: null }, {});
        const hidden = f.guides.get(requireGuide(f.source.overlays[0]!).id)!, hiddenJSON = hidden.toJSON();
        const id = createId(); const result = duplicateDemoScreen(f.doc, id, f.source.id, [], f.placement, {});
        expect(result.screen).toEqual({ ...f.source, id, overlays: [] });
        expect(f.guides.size).toBe(1); expect(hidden.toJSON()).toEqual(hiddenJSON);
    } finally { f.doc.destroy(); }
});
test('bad identities, Guide counts, collisions, gaps and origin reject without changing encoded state', () => {
    const f = fixture();
    try {
        const id = createId(), guideId = createId(), before = Y.encodeStateAsUpdate(f.doc);
        const cases: Parameters<typeof duplicateDemoScreen>[] = [
            [f.doc, id, f.source.id, [], f.placement, {}],
            [f.doc, id, f.source.id, [guideId, guideId], f.placement, {}],
            [f.doc, id, f.source.id, [id], f.placement, {}],
            [f.doc, f.placement.chapterId, f.source.id, [guideId], f.placement, {}],
            [f.doc, id, f.source.id, [f.source.id], f.placement, {}],
            [f.doc, id, createId(), [guideId], f.placement, {}],
            [f.doc, 'bad', f.source.id, [guideId], f.placement, {}],
            [f.doc, id, f.source.id, [guideId], { ...f.placement, previousScreenId: null }, {}],
            [f.doc, id, f.source.id, [guideId], f.placement, null as unknown as object],
        ];
        for (const args of cases) { expect(() => duplicateDemoScreen(...args)).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
        deleteDemoScreen(f.doc, f.source.id, demoScreenPlacement(f.draft(), f.source.id), {});
        const hiddenBytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => duplicateDemoScreen(f.doc, id, f.source.id, [guideId], { ...f.placement, previousScreenId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(hiddenBytes);
    } finally { f.doc.destroy(); }
});

test('pure copy owns nested values, retains terminal Next, and rejects source identity reuse', () => {
    const f = fixture();
    try {
        const source = f.source, id = createId(), guideId = createId();
        requireGuide(source.overlays[0]!).destination = { type: 'next' };
        requireGuide(source.overlays[0]!).appearance = { placement: 'right', pointerVisible: true };
        const copy = copiedDemoScreen(source, id, [guideId]);
        expect(copy).toEqual({ ...source, id, overlays: [{ ...requireGuide(source.overlays[0]!), id: guideId }] });
        requireGuide(copy.overlays[0]!).point.x = 1; requireGuide(copy.overlays[0]!).appearance!.placement = 'left';
        expect(requireGuide(source.overlays[0]!).point.x).toBe(.25); expect(requireGuide(source.overlays[0]!).appearance!.placement).toBe('right');
        for (const [screenId, guideIds] of [[source.id, [guideId]], [id, [source.id]], [id, [requireGuide(source.overlays[0]!).id]]] as [string, string[]][]) expect(() => copiedDemoScreen(source, screenId, guideIds)).toThrow();
        const first = f.guides.get(requireGuide(source.overlays[0]!).id)!; first.set('destination', new Y.Map([['type', 'next']]));
        expect(requireGuide(duplicateDemoScreen(f.doc, id, source.id, [guideId], f.placement, {}).screen.overlays[0]!).destination).toEqual({ type: 'next' });
    } finally { f.doc.destroy(); }
});
test('retained Guide record limit includes hidden records before duplication', () => {
    const f = fixture();
    try {
        for (let i = 1; i < 200; i++) {
            const id = createId();
            createDemoGuide(f.doc, id, { title: 'Hidden', accessibleText: 'Hidden', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId: f.source.id, previousGuideId: requireGuide(f.source.overlays[0]!).id, nextGuideId: null }, {});
            deleteDemoGuide(f.doc, id, { screenId: f.source.id, previousGuideId: requireGuide(f.source.overlays[0]!).id, nextGuideId: null }, {});
        }
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => duplicateDemoScreen(f.doc, createId(), f.source.id, [createId()], f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
test('complete canonical payload budget is checked before caller mutation', () => {
    const f = fixture();
    try {
        let previous = requireGuide(f.source.overlays[0]!).id;
        f.guides.get(previous)!.set('body', new Y.Text('x'.repeat(100_000)));
        for (let i = 1; i < 6; i++) {
            const id = createId();
            createDemoGuide(f.doc, id, { title: 'Guide', accessibleText: 'Guide', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId: f.source.id, previousGuideId: previous, nextGuideId: null }, {});
            f.guides.get(id)!.set('body', new Y.Text('x'.repeat(100_000))); previous = id;
        }
        const draft = f.draft(); expect(draft.chapters[0]!.screens[0]!.overlays).toHaveLength(6);
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => duplicateDemoScreen(f.doc, createId(), f.source.id, Array.from({ length: 6 }, () => createId()), f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
test('retained native tombstones count toward encoded byte budget before duplication', () => {
    const f = fixture();
    try {
        f.doc.gc = false;
        const body = new Y.Text(); f.guides.get(requireGuide(f.source.overlays[0]!).id)!.set('body', body);
        for (let i = 0; i < 20; i++) { if (body.length) body.delete(0, body.length); body.insert(0, 'x'.repeat(100_000)); }
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(before.byteLength).toBeLessThan(2 * 1024 * 1024); expect(f.draft().kind).toBe('demo');
        expect(() => duplicateDemoScreen(f.doc, createId(), f.source.id, [createId()], f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});

test('pure copy keeps default appearance omitted and owns nondefault pointer-only appearance', () => {
    const f = fixture();
    try {
        const source = f.source;
        requireGuide(source.overlays[0]!).appearance = { placement: 'auto', pointerVisible: true };
        expect(requireGuide(copiedDemoScreen(source, createId(), [createId()]).overlays[0]!).appearance).toBeUndefined();
        requireGuide(source.overlays[0]!).appearance!.pointerVisible = false;
        const copy = copiedDemoScreen(source, createId(), [createId()]);
        expect(requireGuide(copy.overlays[0]!).appearance).toEqual({ placement: 'auto', pointerVisible: false });
        expect(requireGuide(copy.overlays[0]!).appearance).not.toBe(requireGuide(source.overlays[0]!).appearance);
    } finally { f.doc.destroy(); }
});
