import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, type DemoHighlight } from './index';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const root = doc.getMap('draft'), [screenId, screen] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, id = createId(), baseline = decodeDraft(Y.encodeStateAsUpdate(doc));
    const expected: DemoHighlight = { id, type: 'highlight', title: 'Selected target', tooltip: 'Plain <script> text', rect: { x: .1, y: .2, width: .3, height: .2 }, style: 'outline', intensity: 'medium', color: 'primary', enabled: true };
    const map = new Y.Map<unknown>([['id', id], ['type', 'highlight'], ['title', new Y.Text(expected.title)], ['tooltip', new Y.Text(expected.tooltip)], ['rect', new Y.Map(Object.entries(expected.rect))], ['style', 'outline'], ['intensity', 'medium'], ['color', 'primary'], ['enabled', true], ['screenId', screenId], ['deleted', false]]);
    (root.get('overlays') as Y.Map<unknown>).set(id, map);
    (screen.get('overlayOrder') as Y.Array<string>).push([id]);
    return { doc, root, screenId, screen, id, map, baseline, expected };
}
test('Highlight canonical projection preserves exact legacy Guide bytes and plain tooltip', () => {
    const f = fixture();
    try {
        const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        if (draft.kind !== 'demo' || f.baseline.kind !== 'demo')
            throw Error('Demo required');
        expect(draft.chapters[0]!.screens[0]!.overlays[1]).toEqual(f.expected);
        expect(JSON.stringify(draft.chapters[0]!.screens[0]!.overlays[0])).toBe(JSON.stringify(f.baseline.chapters[0]!.screens[0]!.overlays[0]));
    }
    finally {
        f.doc.destroy();
    }
});
test('hidden Highlight stays strictly validated and owns retained unformatted text and geometry', () => {
    for (const mutate of [(f: ReturnType<typeof fixture>) => f.map.set('destination', new Y.Map()), (f: ReturnType<typeof fixture>) => f.map.set('trigger', 'click'), (f: ReturnType<typeof fixture>) => f.map.set('color', '#ffffff'), (f: ReturnType<typeof fixture>) => f.map.set('intensity', 4), (f: ReturnType<typeof fixture>) => f.map.delete('screenId'), (f: ReturnType<typeof fixture>) => f.map.set('tooltip', new Y.XmlText('rich')), (f: ReturnType<typeof fixture>) => (f.map.get('title') as Y.Text).format(0, 1, { bold: true }), (f: ReturnType<typeof fixture>) => (f.map.get('rect') as Y.Map<unknown>).set('width', .99)]) {
        const f = fixture();
        try {
            f.map.set('deleted', true);
            (f.screen.get('overlayOrder') as Y.Array<string>).delete(1, 1);
            expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.baseline);
            mutate(f);
            expect(() => decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
        }
        finally {
            f.doc.destroy();
        }
    }
});
import { createDemoCta, createDemoHighlight, initialDemoHighlight, demoHighlightRecords, canonicalInitialDemoHighlight, validateDemoHighlightInput, demoNavigation, resolveDemoGuideDestination, demoPublicationReadiness, buildDuplicateDraft, duplicateDemoScreen, deleteDemoScreen, restoreDeletedDemoScreen, createDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, replaceDemoScreenImage, restoreDemoScreenImage, getDraftCtaSave, getDraftGuideDestination, getDraftGuidePoint, type DemoHighlightInput } from './index';
import { DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES, materializeDraft } from './draft-validation';
const input: DemoHighlightInput = { title: ' New target ', tooltip: '<b>plain</b>', rect: { x: .4, y: .4, width: .2, height: .2 }, style: 'scrim', intensity: 'high', color: 'highlight' };
const read = (doc: Y.Doc) => { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo')
    throw Error('Demo required'); return draft; };
test('trusted insertion freezes input, preserves mixed adjacency and uses independent native containers', () => {
    const f = fixture();
    try {
        const id = createId(), proposal = structuredClone(input), placement = { screenId: f.screenId, previousOverlayId: f.id, nextOverlayId: null };
        const result = createDemoHighlight(f.doc, id, proposal, placement, {});
        proposal.rect.x = .1;
        result.highlight.rect.x = .1;
        const original = initialDemoHighlight(id, input);
        expect(canonicalInitialDemoHighlight(id, input)).toBe(JSON.stringify({ id, type: 'highlight', title: 'New target', tooltip: '<b>plain</b>', rect: { x: .4, y: .4, width: .2, height: .2 }, style: 'scrim', intensity: 'high', color: 'highlight', enabled: true }));
        expect(read(f.doc).chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([read(f.doc).chapters[0]!.screens[0]!.overlays[0]!.id, f.id, id]);
        const created = (f.root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
        expect(created.get('rect')).not.toBe(f.map.get('rect'));
        expect(created.get('title')).not.toBe(f.map.get('title'));
        expect(demoHighlightRecords(f.doc).find(r => r.id === id)?.highlight).toEqual(original);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => createDemoHighlight(f.doc, createId(), input, placement, {})).toThrow();
        expect(() => createDemoHighlight(f.doc, f.id, input, { screenId: f.screenId, previousOverlayId: id, nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('Highlight validates exact inputs, Unicode scalar limits, semantic tokens and wholly source geometry', () => {
    expect(validateDemoHighlightInput({ ...input, title: '😀'.repeat(1000), tooltip: '😀'.repeat(4000) }).title).toBe('😀'.repeat(1000));
    for (const bad of [{ ...input, title: ' ' }, { ...input, title: '😀'.repeat(1001) }, { ...input, tooltip: '😀'.repeat(4001) }, { ...input, tooltip: '\ud800' }, { ...input, style: 'url(css)' }, { ...input, intensity: 'strong' }, { ...input, color: '#fff' }, { ...input, trigger: 'click' }, { ...input, rect: { ...input.rect, [Symbol('extra')]: true } }, { ...input, rect: { ...input.rect, width: Infinity } }, { ...input, rect: { ...input.rect, x: .9 } }, { ...input, [Symbol('extra')]: true }])
        expect(() => validateDemoHighlightInput(bad)).toThrow();
});
test('Highlights never create routes or satisfy Finish; Guide and CTA APIs reject their IDs', () => {
    const f = fixture();
    try {
        const draft = read(f.doc), navigation = demoNavigation(draft);
        expect(navigation.destinations.map(r => r.overlayId)).toEqual([draft.chapters[0]!.screens[0]!.overlays[0]!.id]);
        expect(() => resolveDemoGuideDestination(draft, f.id)).toThrow('no destination');
        for (const get of [getDraftCtaSave, getDraftGuideDestination, getDraftGuidePoint])
            expect(() => get(f.doc, f.id)).toThrow();
        draft.chapters[0]!.screens[0]!.overlays = [draft.chapters[0]!.screens[0]!.overlays[1]!];
        expect(demoNavigation(draft)).toMatchObject({ startScreenId: f.screenId, destinations: [], next: [], reachableFinish: false });
        expect(demoPublicationReadiness(draft).counts.overlayCount).toBe(1);
        expect(demoPublicationReadiness(draft).issues.map(i => i.code)).toEqual(['no-reachable-finish']);
    }
    finally {
        f.doc.destroy();
    }
});
test('Screen and whole Demo copies preserve Highlight payload with fresh IDs and independent native text/rect', () => {
    const f = fixture();
    try {
        const source = read(f.doc).chapters[0]!.screens[0]!, chapterId = read(f.doc).chapters[0]!.id, newId = createId(), overlayIds = source.overlays.map(() => createId());
        const copy = duplicateDemoScreen(f.doc, newId, f.screenId, overlayIds, { chapterId, previousScreenId: f.screenId, nextScreenId: null }, {});
        expect(copy.screen.overlays[1]).toEqual({ ...f.expected, id: overlayIds[1]! });
        const copiedMap = (f.root.get('overlays') as Y.Map<Y.Map<unknown>>).get(overlayIds[1]!)!;
        for (const key of ['title', 'tooltip', 'rect'])
            expect(copiedMap.get(key)).not.toBe(f.map.get(key));
        expect(copiedMap.get('screenId')).toBe(newId);
        const duplicate = buildDuplicateDraft(Y.encodeStateAsUpdate(f.doc), 'Copied Demo'), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, duplicate.state);
            const copied = read(doc).chapters[0]!.screens[0]!, mark = copied.overlays[1]!;
            expect(mark).toEqual({ ...f.expected, id: mark.id });
            expect(mark.id).not.toBe(f.id);
            const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(mark.id)!;
            expect(map.get('screenId')).toBe(copied.id);
            (map.get('tooltip') as Y.Text).insert(0, 'Copy: ');
            expect((f.map.get('tooltip') as Y.Text).toString()).toBe(f.expected.tooltip);
        }
        finally {
            doc.destroy();
        }
    }
    finally {
        f.doc.destroy();
    }
});
test('parent Screen/Chapter hide/restore and screenshot replacement retain Highlight identity and payload', () => {
    const f = fixture();
    try {
        const chapter = read(f.doc).chapters[0]!, screen = chapter.screens[0]!, screenPlacement = { chapterId: chapter.id, previousScreenId: null, nextScreenId: null };
        const identities = [f.map, ...['title', 'tooltip', 'rect'].map(k => f.map.get(k))];
        deleteDemoScreen(f.doc, f.screenId, screenPlacement, {});
        expect(read(f.doc).chapters[0]!.screens).toEqual([]);
        expect(demoHighlightRecords(f.doc)[0]!.highlight).toEqual(f.expected);
        restoreDeletedDemoScreen(f.doc, f.screenId, screenPlacement, {});
        expect(read(f.doc).chapters[0]!.screens[0]).toEqual(screen);
        // A retained Chapter requires another visible Chapter before ordinary deletion.
        const other = createId();
        createDemoChapter(f.doc, other, { title: 'Empty' }, { previousChapterId: chapter.id, nextChapterId: null }, {});
        const cp = { previousChapterId: null, nextChapterId: other };
        deleteDemoChapter(f.doc, chapter.id, cp, {});
        expect(demoHighlightRecords(f.doc)[0]!.highlight).toEqual(f.expected);
        restoreDeletedDemoChapter(f.doc, chapter.id, cp, {});
        const replacement = replaceDemoScreenImage(f.doc, f.screenId, screen, { assetId: createId(), altText: 'New image', width: 900, height: 700, fit: 'contain', keepGuides: false }, {});
        expect(replacement.after.overlays).toEqual([]);
        expect(demoHighlightRecords(f.doc)[0]!.deleted).toBe(true);
        restoreDemoScreenImage(f.doc, f.screenId, replacement.after, screen, {});
        expect(read(f.doc).chapters[0]!.screens[0]).toEqual(screen);
        expect([f.map, ...['title', 'tooltip', 'rect'].map(k => f.map.get(k))]).toEqual(identities);
    }
    finally {
        f.doc.destroy();
    }
});
test('trusted Highlight insertion rejects encoded overflow before any caller allocation', () => {
    const f = fixture();
    let padded: Y.Doc | undefined;
    try {
        const source = Y.encodeStateAsUpdate(f.doc);
        let size = DRAFT_MAX_STATE_BYTES - source.byteLength;
        for (let i = 0; i < 5; i++) {
            padded?.destroy();
            padded = new Y.Doc({ gc: false });
            Y.applyUpdate(padded, source);
            padded.clientID = f.doc.clientID;
            const summary = padded.getMap('draft').get('summary') as Y.Text;
            summary.insert(0, 'x'.repeat(size));
            summary.delete(0, size);
            const difference = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(padded).byteLength;
            if (!difference)
                break;
            size += difference;
        }
        const bytes = Y.encodeStateAsUpdate(padded!);
        expect(bytes.byteLength).toBe(DRAFT_MAX_STATE_BYTES);
        expect(() => materializeDraft(padded!)).not.toThrow();
        expect(() => createDemoHighlight(padded!, createId(), input, { screenId: f.screenId, previousOverlayId: f.id, nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(padded!)).toEqual(bytes);
    }
    finally {
        padded?.destroy();
        f.doc.destroy();
    }
});
import { DRAFT_BODY_MAX_CHARACTERS } from './draft-body-validation';
test('trusted Highlight insertion rejects retained canonical overflow without touching native state', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Near limit', '', Array.from({ length: 12 }, () => ({ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, screen = [...screens][0]!, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
        let remaining = DRAFT_MAX_CANONICAL_BYTES - new TextEncoder().encode(JSON.stringify(materializeDraft(doc))).byteLength;
        for (const guide of overlays.values()) {
            const count = Math.min(remaining, DRAFT_BODY_MAX_CHARACTERS);
            (guide.get('body') as Y.Text).insert(0, 'x'.repeat(count));
            remaining -= count;
        }
        expect(remaining).toBe(0);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => materializeDraft(doc)).not.toThrow();
        expect(() => createDemoHighlight(doc, createId(), input, { screenId: screen[0], previousOverlayId: (screen[1].get('overlayOrder') as Y.Array<string>).get(0), nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    finally {
        doc.destroy();
    }
});
test('inserting Highlight keeps mixed legacy Guide and CTA canonical bytes exact', () => {
    const f = fixture();
    try {
        (f.screen.get('overlayOrder') as Y.Array<string>).delete(1, 1);
        (f.root.get('overlays') as Y.Map<unknown>).delete(f.id);
        const guideId = read(f.doc).chapters[0]!.screens[0]!.overlays[0]!.id, ctaId = createId();
        createDemoCta(f.doc, ctaId, { title: 'CTA', accessibleText: 'Continue', rect: { x: .1, y: .1, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } }, { screenId: f.screenId, previousOverlayId: guideId, nextOverlayId: null }, {});
        const before = read(f.doc).chapters[0]!.screens[0]!.overlays.map(o => JSON.stringify(o));
        createDemoHighlight(f.doc, createId(), input, { screenId: f.screenId, previousOverlayId: ctaId, nextOverlayId: null }, {});
        expect(read(f.doc).chapters[0]!.screens[0]!.overlays.slice(0, 2).map(o => JSON.stringify(o))).toEqual(before);
    }
    finally {
        f.doc.destroy();
    }
});
