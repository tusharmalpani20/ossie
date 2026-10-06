import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft } from './index';
test('independently hidden managed Guide remains validated without entering Screen projection', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
        const root = doc.getMap('draft'), [screenId, screen] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, [guideId, guide] = [...(root.get('overlays') as Y.Map<Y.Map<unknown>>)][0]!;
        guide.set('screenId', screenId);
        guide.set('deleted', true);
        (screen.get('overlayOrder') as Y.Array<string>).delete(0, 1);
        const d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw Error();
        expect(d.chapters[0]!.screens[0]!.overlays).toEqual([]);
        expect(guide.get('id')).toBe(guideId);
    }
    finally {
        doc.destroy();
    }
});
import { deleteDemoGuide, createDemoGuide, removeDemoGuide, restoreDemoGuide, demoGuideRecords, initialDemoGuide, canonicalInitialDemoGuide, canonicalDemoGuideProposal, createDemoChapter, deleteDemoChapter, editDraftLabel, getDraftGuidePoint } from './index';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== 'demo')
        throw Error();
    const chapter = draft.chapters[0]!, screen = chapter.screens[0]!, input = { title: ' New Guide ', accessibleText: ' Choose target ', point: { x: .2, y: .3 }, destination: { type: 'finish' as const } }, placement = { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null };
    return { doc, chapter, screen, input, placement };
}
test('create/hide/restore keeps all containers and excludes private metadata from exact initial JSON', () => {
    const f = fixture();
    try {
        const id = createId(), created = createDemoGuide(f.doc, id, f.input, f.placement, {}), map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, ids = [map._item!.id, ...['title', 'accessibleText', 'body', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id)];
        expect(JSON.stringify(created.guide)).toBe(canonicalInitialDemoGuide(id, f.input));
        expect(created.guide).toEqual(initialDemoGuide(id, f.input));
        expect(created.guide.title).toBe('New Guide');
        removeDemoGuide(f.doc, id, f.placement, {});
        expect(demoGuideRecords(f.doc).find(r => r.id === id)).toMatchObject({ screenId: f.screen.id, managed: true, deleted: true, guide: created.guide });
        expect(() => editDraftLabel(f.doc, { type: 'guide', id, field: 'body' }, 'hidden', {})).toThrow();
        expect(() => getDraftGuidePoint(f.doc, id)).toThrow();
        restoreDemoGuide(f.doc, id, f.placement, {});
        expect([map._item!.id, ...['title', 'accessibleText', 'body', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id)]).toEqual(ids);
        const original = demoGuideRecords(f.doc).find(r => r.id === f.screen.overlays[0]!.id)!;
        expect(original.managed).toBe(false);
        expect(original.guide).toEqual(requireGuide(f.screen.overlays[0]!));
    }
    finally {
        f.doc.destroy();
    }
});
test('hidden parent and changed exact gap reject exposing a retained Guide', () => {
    const f = fixture();
    try {
        const id = createId();
        createDemoGuide(f.doc, id, f.input, f.placement, {});
        removeDemoGuide(f.doc, id, f.placement, {});
        createDemoGuide(f.doc, createId(), f.input, f.placement, {});
        expect(() => restoreDemoGuide(f.doc, id, f.placement, {})).toThrow();
        const other = createId();
        createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {});
        deleteDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {});
        expect(() => restoreDemoGuide(f.doc, id, f.placement, {})).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test.each(['owner', 'partial', 'exposure', 'idcollision'])('strict retained Guide ownership rejects %s corruption', kind => {
    const f = fixture();
    try {
        const id = createId();
        createDemoGuide(f.doc, id, f.input, f.placement, {});
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
        if (kind === 'owner')
            map.set('screenId', createId());
        if (kind === 'partial')
            map.delete('screenId');
        if (kind === 'exposure')
            map.set('deleted', true);
        if (kind === 'idcollision')
            map.set('id', f.screen.id);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('Guide protocol is copied strict eight fields and forbids hidden/source caller metadata', () => {
    const f = fixture();
    try {
        const p = { contentId: createId(), generation: 1, action: 'create' as const, guideId: null, guide: f.input, placement: f.placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        const serialized = JSON.parse(canonicalDemoGuideProposal(p));
        expect(serialized.guide.title).toBe('New Guide');
        expect(Object.keys(serialized)).toHaveLength(9);
        expect(() => canonicalDemoGuideProposal({ ...p, guide: { ...f.input, screenId: f.screen.id } as never })).toThrow();
        expect(() => canonicalDemoGuideProposal({ ...p, action: 'remove', guideId: createId(), guide: null, expectedRevision: null })).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('hidden Guide body bytes contribute independently to aggregate limit', () => {
    const f = fixture();
    try {
        for (let i = 0; i < 10; i++) {
            const id = createId();
            createDemoGuide(f.doc, id, f.input, f.placement, {});
            editDraftLabel(f.doc, { type: 'guide', id, field: 'body' }, 'x'.repeat(100000), {});
            removeDemoGuide(f.doc, id, f.placement, {});
        }
        const id = createId();
        createDemoGuide(f.doc, id, f.input, f.placement, {});
        editDraftLabel(f.doc, { type: 'guide', id, field: 'body' }, 'x'.repeat(100000), {});
        expect(Y.encodeStateAsUpdate(f.doc).byteLength).toBeLessThan(2 * 1024 * 1024);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('all retained Guides share the existing 200 record ceiling', () => {
    const f = fixture();
    try {
        for (let i = 0; i < 199; i++) {
            const id = createId();
            createDemoGuide(f.doc, id, f.input, f.placement, {});
            removeDemoGuide(f.doc, id, f.placement, {});
        }
        expect(demoGuideRecords(f.doc)).toHaveLength(200);
        expect(() => createDemoGuide(f.doc, createId(), f.input, f.placement, {})).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test.each(['blank', 'nul', 'unicode', 'geometry', 'unknown'])('initial Guide input rejects %s', kind => {
    const f = fixture();
    try {
        const bad = kind === 'blank' ? { ...f.input, title: '   ' } : kind === 'nul' ? { ...f.input, accessibleText: 'a\0b' } : kind === 'unicode' ? { ...f.input, title: '\ud800' } : kind === 'geometry' ? { ...f.input, point: { x: NaN, y: .5 } } : { ...f.input, destination: { type: 'unsupported' } };
        expect(() => initialDemoGuide(createId(), bad as never)).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('ordinary Guide deletion proposal carries only authoritative target review fields', () => {
    const f = fixture();
    try {
        const proposal = { contentId: createId(), generation: 1, action: 'delete' as const, guideId: f.screen.overlays[0]!.id, guide: null, placement: { screenId: f.screen.id, previousGuideId: null, nextGuideId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDemoGuideProposal(proposal as never))).toEqual(proposal);
    }
    finally {
        f.doc.destroy();
    }
});
test('captured deletion retains exact edited payload and every native container', () => {
    const f = fixture();
    try {
        const id = f.screen.overlays[0]!.id, map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
        // Captured bodies may be legacy empty scalars; trusted room preparation supplies Y.Text.
        map.set('body', new Y.Text('Instructions\nUnicode 🐙'));
        editDraftLabel(f.doc, { type: 'guide', id, field: 'title' }, '  Edited target  ', {});
        editDraftLabel(f.doc, { type: 'guide', id, field: 'accessibleText' }, '  Exact accessibility  ', {});
        const expected = demoGuideRecords(f.doc).find(r => r.id === id)!.guide;
        const types = [map, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => map.get(k))];
        const gap = { screenId: f.screen.id, previousGuideId: null, nextGuideId: null };
        expect(deleteDemoGuide(f.doc, id, gap, {}).guide).toEqual(expected);
        expect(demoGuideRecords(f.doc).find(r => r.id === id)).toMatchObject({ managed: true, deleted: true, screenId: f.screen.id, guide: expected });
        restoreDemoGuide(f.doc, id, gap, {});
        expect(demoGuideRecords(f.doc).find(r => r.id === id)!.guide).toEqual(expected);
        expect([map, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => map.get(k))]).toEqual(types);
        expect(expected.title).toBe('  Edited target  ');
        expect(expected.body).toBe('Instructions\nUnicode 🐙');
        expect(map.get('deleted')).toBe(false);
    }
    finally {
        f.doc.destroy();
    }
});
