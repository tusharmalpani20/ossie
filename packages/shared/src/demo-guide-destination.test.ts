import type {DemoOverlay} from "./draft-types";
function requireGuide(overlay:DemoOverlay){if(overlay.type!=="guide")throw Error("Expected captured Guide");return overlay;}
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, editDraftGuideDestination, getDraftGuideDestination, validateDemoGuideDestination, canonicalDemoGuideDestinationProposal, demoNavigation, resolveDemoGuideDestination, type DemoGuideDestination } from './index';
test('retained Guide destinations materialize all six variants including orphan IDs', () => {
    const seed = buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .2, y: .3 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, seed.state);
    try {
        const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, guide = [...overlays.values()][0]!, destination = guide.get('destination') as Y.Map<unknown>;
        for (const value of ([{ type: 'none' }, { type: 'next' }, { type: 'finish' }, { type: 'screen', screenId: createId() }, { type: 'chapter', chapterId: createId() }, { type: 'url', url: 'https://example.test/path' }] satisfies DemoGuideDestination[])) {
            doc.transact(() => { for (const key of destination.keys())
                destination.delete(key); for (const [key, v] of Object.entries(value))
                destination.set(key, v); });
            const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
            expect(draft.kind).toBe('demo');
            if (draft.kind !== 'demo')
                throw Error();
            expect(requireGuide(draft.chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual(value);
        }
    }
    finally {
        doc.destroy();
    }
});
function sample() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [0, 1].map(i => ({ assetId: createId(), width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Image', sourceUrl: null, click: { x: .2, y: .3 } }))).state); return doc; }
test('retained-map editor couples type/target, preserves labels/point and avoids no-op writes', () => {
    const doc = sample();
    try {
        const before = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (before.kind !== 'demo')
            throw Error();
        const guide = requireGuide(before.chapters[0]!.screens[0]!.overlays[0]!), map = getDraftGuideDestination(doc, guide.id), id = map._item!.id;
        expect(editDraftGuideDestination(doc, guide.id, { type: 'url', url: 'https://example.test/path' }, {})).toBe(true);
        expect(map._item!.id).toEqual(id);
        expect(map.toJSON()).toEqual({ type: 'url', url: 'https://example.test/path' });
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(editDraftGuideDestination(doc, guide.id, { type: 'url', url: 'https://example.test/path' }, {})).toBe(false);
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        expect(editDraftGuideDestination(doc, guide.id, { type: 'finish' }, {})).toBe(true);
        expect(map.toJSON()).toEqual({ type: 'finish' });
        const after = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (after.kind !== 'demo')
            throw Error();
        expect({ ...requireGuide(after.chapters[0]!.screens[0]!.overlays[0]!), destination: guide.destination }).toEqual(guide);
    }
    finally {
        doc.destroy();
    }
});
test('strict destination values reject unsafe/oversize URLs and coupled-field contamination', () => {
    for (const url of ['http://example.test', 'javascript:alert(1)', 'https://user:pass@example.test', 'https://example.test/\n', 'https://example.test/' + 'x'.repeat(2048), 'https://example.test/\ud800', 'http://localhost.evil.test'])
        expect(() => validateDemoGuideDestination({ type: 'url', url })).toThrow();
    for (const url of ['https://example.test/path?q=hello#part', 'http://localhost:4000', 'http://127.0.0.1:4000', 'http://[::1]:4000'])
        expect(validateDemoGuideDestination({ type: 'url', url })).toEqual({ type: 'url', url });
    for (const value of [{ type: 'next', screenId: createId() }, { type: 'screen', screenId: createId(), chapterId: createId() }, { type: 'chapter' }, { type: 'finish', url: 'https://example.test' }])
        expect(() => validateDemoGuideDestination(value)).toThrow();
});
test('navigation resolves durable targets, broken orphans, empty Chapters and cycles without reachable Finish', () => {
    const doc = sample();
    try {
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== 'demo')
            throw Error();
        const chapter = draft.chapters[0]!, first = chapter.screens[0]!, last = chapter.screens[1]!, guide = first.overlays[0]!;
        if(guide.type!=="guide")throw Error("Guide required");
        expect(demoNavigation(draft).reachableFinish).toBe(true);
        guide.destination = { type: 'screen', screenId: first.id };
        expect(resolveDemoGuideDestination(draft, guide.id)).toMatchObject({ status: 'resolved', targetScreenId: first.id });
        expect(demoNavigation(draft).issues.some(i => i.type === 'no-reachable-finish')).toBe(true);
        guide.destination = { type: 'screen', screenId: createId() };
        expect(resolveDemoGuideDestination(draft, guide.id).issue).toBe('missing-screen');
        const empty = { id: createId(), title: 'Empty', screens: [] };
        draft.chapters.push(empty);
        guide.destination = { type: 'chapter', chapterId: empty.id };
        expect(resolveDemoGuideDestination(draft, guide.id).issue).toBe('empty-chapter');
        guide.destination = { type: 'chapter', chapterId: chapter.id };
        expect(resolveDemoGuideDestination(draft, guide.id).targetScreenId).toBe(first.id);
        guide.destination = { type: 'url', url: 'https://example.test' };
        expect(demoNavigation(draft).reachableFinish).toBe(false);
        guide.destination = { type: 'screen', screenId: last.id };
        expect(demoNavigation(draft).reachableFinish).toBe(true);
    }
    finally {
        doc.destroy();
    }
});
test('canonical proposal binds exact immutable oriented destinations and source UUIDs', () => {
    const contentId = createId(), guideId = createId(), p = { contentId, generation: 1, action: 'change' as const, guideId, before: { type: 'next' as const }, after: { type: 'finish' as const }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDemoGuideDestinationProposal(p))).toEqual(p);
    expect(() => canonicalDemoGuideDestinationProposal({ ...p, after: p.before })).toThrow();
    expect(() => canonicalDemoGuideDestinationProposal({ ...p, extra: 1 } as typeof p)).toThrow();
    const source = crypto.randomUUID();
    expect(JSON.parse(canonicalDemoGuideDestinationProposal({ ...p, action: 'undo', before: p.after, after: p.before, expectedRevision: null, sourceOperationId: source, expectedOperationId: source }))).toMatchObject({ action: 'undo', before: { type: 'finish' }, after: { type: 'next' }, sourceOperationId: source });
});

test('informational Guides retain a strict no-action destination without creating a path to Finish', () => {
    expect(validateDemoGuideDestination({ type: 'none' })).toEqual({ type: 'none' });
    expect(() => validateDemoGuideDestination({ type: 'none', screenId: createId() })).toThrow();
    const doc = sample();
    try {
        const before = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (before.kind !== 'demo') throw Error('Demo required');
        const guide = requireGuide(before.chapters[0]!.screens[0]!.overlays[0]!);
        expect(editDraftGuideDestination(doc, guide.id, { type: 'none' }, {})).toBe(true);
        const saved = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (saved.kind !== 'demo') throw Error('Demo required');
        expect(requireGuide(saved.chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual({ type: 'none' });
        expect(resolveDemoGuideDestination(saved, guide.id)).toMatchObject({ status: 'stay', targetScreenId: null, issue: null });
        const navigation = demoNavigation(saved);
        expect(navigation.issues.filter(issue => issue.overlayId === guide.id)).toEqual([]);
        expect(navigation.reachableFinish).toBe(false);
        expect(navigation.issues.some(issue => issue.type === 'no-reachable-finish')).toBe(true);
    } finally { doc.destroy(); }
});

test('an informational Guide can coexist with a real path to Finish', () => {
    const doc = sample();
    try {
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== 'demo') throw Error('Demo required');
        const screen = draft.chapters[0]!.screens[0]!;
        if ('cardKind' in screen) throw Error('Screenshot required');
        const original = requireGuide(screen.overlays[0]!);
        screen.overlays.push({ ...original, id: createId(), title: 'Information only', destination: { type: 'none' } });
        const navigation = demoNavigation(draft);
        expect(navigation.reachableFinish).toBe(true);
        expect(navigation.issues).toEqual([]);
    } finally { doc.destroy(); }
});
