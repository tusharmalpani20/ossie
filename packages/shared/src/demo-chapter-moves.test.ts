import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoChapter, decodeDraft, demoChapterPlacement, moveDemoChapter, previewDemoChapterMove, demoChapterMoveConsequences, canonicalDemoChapterMoveProposal, type DemoDraft } from './index';
function draft(doc: Y.Doc): DemoDraft { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
    throw Error(); return d; }
function setup() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', Array.from({ length: 2 }, (_, i) => ({ assetId: createId(), width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Purple', sourceUrl: null, click: { x: .25, y: .5 } }))).state); const first = draft(doc).chapters[0]!.id, second = createId(), third = createId(); createDemoChapter(doc, second, { title: 'Empty' }, { previousChapterId: first, nextChapterId: null }, {}); createDemoChapter(doc, third, { title: 'Later' }, { previousChapterId: second, nextChapterId: null }, {}); return { doc, first, second, third }; }
test('populated and empty Chapter moves preserve all native units and captured flag absence', () => {
    const { doc, first, second, third } = setup();
    try {
        const original = draft(doc), root = doc.getMap('draft'), maps = ['chapters', 'screens', 'overlays'].map(k => root.get(k) as Y.Map<Y.Map<unknown>>), parts = maps.flatMap(collection => [...collection].flatMap(([id, map]) => [{ collection, id, map, entries: [...map].filter(([, v]) => v instanceof Y.AbstractType) }]));
        const move = { chapterId: first, from: demoChapterPlacement(original, first), to: { previousChapterId: third, nextChapterId: null } };
        const preview = previewDemoChapterMove(original, move);
        expect(preview.chapters.map(c => c.id)).toEqual([second, third, first]);
        expect(original.chapters[0]!.id).toBe(first);
        preview.chapters[2]!.screens[0]!.title = 'Local';
        expect(original.chapters[0]!.screens[0]!.title).toBe('Next');
        moveDemoChapter(doc, move, {});
        expect(draft(doc).chapters[2]).toEqual(original.chapters[0]);
        expect(maps[0]!.get(first)!.has('deleted')).toBe(false);
        for (const p of parts) {
            expect(p.collection.get(p.id)).toBe(p.map);
            for (const [field, value] of p.entries)
                expect(p.map.get(field)).toBe(value);
        }
        moveDemoChapter(doc, { chapterId: first, from: move.to, to: move.from }, {});
        expect(draft(doc)).toEqual(original);
        moveDemoChapter(doc, { chapterId: second, from: demoChapterPlacement(draft(doc), second), to: { previousChapterId: null, nextChapterId: first } }, {});
        expect(draft(doc).chapters[0]!.screens).toEqual([]);
    }
    finally {
        doc.destroy();
    }
});
test('invalid target-excluded gaps, hidden targets and no-op reject before mutation', () => {
    const { doc, first, second, third } = setup();
    try {
        const move = { chapterId: first, from: demoChapterPlacement(draft(doc), first), to: { previousChapterId: third, nextChapterId: null } };
        for (const bad of [{ ...move, to: move.from }, { ...move, to: { previousChapterId: first, nextChapterId: null } }, { ...move, from: { previousChapterId: second, nextChapterId: null } }, { ...move, to: { previousChapterId: second, nextChapterId: null } }, { ...move, chapterId: createId() }]) {
            const bytes = Y.encodeStateAsUpdate(doc);
            expect(() => moveDemoChapter(doc, bad, {})).toThrow();
            expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        }
    }
    finally {
        doc.destroy();
    }
});
test('Chapter ordering consequences retain terminal Next and report empty-first missing start', () => {
    const { doc, first, second } = setup();
    try {
        const d = draft(doc), p = demoChapterMoveConsequences(d, { chapterId: second, from: demoChapterPlacement(d, second), to: { previousChapterId: null, nextChapterId: first } });
        expect(p.before.startScreenId).toBe(d.chapters[0]!.screens[0]!.id);
        expect(p.after.startScreenId).toBeNull();
        expect(p.after.issues).toEqual([{ type: 'missing-start', chapterId: second, screenId: null, overlayId: null },{type:'no-reachable-finish',chapterId:second,screenId:null,overlayId:null}]);
        expect(p.nextChanges).toEqual([]);
        expect(draft(doc)).toEqual(d);
    }
    finally {
        doc.destroy();
    }
});
test('strict nine-key Chapter move proposals preserve original full review digest and inverse orientation', () => {
    const { doc, first, third } = setup();
    try {
        const p = { contentId: createId(), generation: 1, action: 'move' as const, chapterId: first, from: demoChapterPlacement(draft(doc), first), to: { previousChapterId: third, nextChapterId: null }, chapterDigest: 'a'.repeat(64), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(Object.keys(JSON.parse(canonicalDemoChapterMoveProposal(p)))).toHaveLength(10);
        const inverse = { ...p, action: 'undo' as const, expectedRevision: null, sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID() };
        expect(JSON.parse(canonicalDemoChapterMoveProposal(inverse)).from).toEqual(p.from);
        for (const bad of [{ ...p, extra: true }, { ...p, chapterDigest: 'BAD' }, { ...p, sourceOperationId: crypto.randomUUID() }, { ...inverse, expectedRevision: 2 }])
            expect(() => canonicalDemoChapterMoveProposal(bad)).toThrow();
    }
    finally {
        doc.destroy();
    }
});
