import { materializeDraft } from './draft-validation';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft } from './index';
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state); return doc; }
test('hidden empty managed Chapter retains title/order but stays outside visible structure', () => {
    const doc = blank();
    try {
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, id = createId();
        chapters.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('Later')], ['screenOrder', new Y.Array<string>()], ['deleted', true]]));
        expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({ kind: 'demo', chapters: [{ title: 'Workflow', screens: [] }] });
    }
    finally {
        doc.destroy();
    }
});
import { createDemoChapter, removeDemoChapter, restoreDemoChapter, demoChapterRecords, demoChapterPlacement, initialDemoChapter, canonicalInitialDemoChapter, canonicalDemoChapterProposal, getDraftLabel, createDemoScreen, removeDemoScreen, restoreDemoScreen, type DemoChapterProposal } from './index';
function draft(doc: Y.Doc) {
    const d = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (d.kind !== 'demo')
        throw Error();
    return d;
}
function gap(doc: Y.Doc) { return { previousChapterId: draft(doc).chapters.at(-1)!.id, nextChapterId: null }; }
test('Chapter lifecycle preserves map/title/order identity and exact immutable empty payload', () => {
    const doc = blank(), id = createId(), placement = gap(doc);
    try {
        createDemoChapter(doc, id, { title: '  Review  ' }, placement, {});
        const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!, title = map.get('title'), order = map.get('screenOrder');
        expect(canonicalInitialDemoChapter(id, { title: '  Review  ' })).toBe(JSON.stringify({ id, title: 'Review', screens: [] }));
        expect(demoChapterPlacement(draft(doc), id)).toEqual(placement);
        removeDemoChapter(doc, id, placement, {});
        expect(demoChapterRecords(doc).find(r => r.id === id)).toEqual({ id, managed: true, deleted: true, chapter: { id, title: 'Review', screens: [] } });
        expect(() => getDraftLabel(doc, { type: 'chapter', id, field: 'title' })).toThrow();
        restoreDemoChapter(doc, id, placement, {});
        expect(map.get('title')).toBe(title);
        expect(map.get('screenOrder')).toBe(order);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => removeDemoChapter(doc, id, { previousChapterId: null, nextChapterId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    finally {
        doc.destroy();
    }
});
test('own Chapter Screen insertion chronology retains hidden child and nested identity', () => {
    const doc = blank(), chapterId = createId(), screenId = createId(), placement = gap(doc);
    try {
        createDemoChapter(doc, chapterId, { title: 'Later' }, placement, {});
        const screenGap = { chapterId, previousScreenId: null, nextScreenId: null };
        createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 9, 7, screenGap, {});
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => removeDemoChapter(doc, chapterId, placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        removeDemoScreen(doc, screenId, screenGap, {});
        removeDemoChapter(doc, chapterId, placement, {});
        expect(() => restoreDemoScreen(doc, screenId, screenGap, {})).toThrow();
        restoreDemoChapter(doc, chapterId, placement, {});
        restoreDemoScreen(doc, screenId, screenGap, {});
        expect(draft(doc).chapters[1]!.screens[0]!.id).toBe(screenId);
    }
    finally {
        doc.destroy();
    }
});
test('Chapter wire has exactly eight fields and normalized create-only title', () => {
    const doc = blank();
    try {
        const p: DemoChapterProposal & {
            contentId: string;
        } = { contentId: createId(), generation: 1, action: 'create', chapterId: null, chapter: { title: ' Review ' }, placement: gap(doc), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDemoChapterProposal(p)).chapter).toEqual({ title: 'Review' });
        for (const bad of [{ ...p, extra: true }, { ...p, chapter: { title: ' ' } }, { ...p, chapter: { title: '\ud800' } }, { ...p, chapter: { title: 'x'.repeat(256) } }, { ...p, chapter: { title: 'Good', screens: [] } }, { ...p, placement: { ...p.placement, chapterId: createId() } }, { ...p, placement: { previousChapterId: [p.placement.previousChapterId], nextChapterId: null } }, { ...p, action: 'remove', chapterId: createId(), chapter: null, expectedRevision: null }])
            expect(() => canonicalDemoChapterProposal(bad as typeof p)).toThrow();
        expect(JSON.parse(canonicalDemoChapterProposal({ ...p, action: 'remove', chapterId: createId(), chapter: null, expectedRevision: null, sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID() })).action).toBe('remove');
    }
    finally {
        doc.destroy();
    }
});
test('hidden Chapter cannot be active, populated, malformed or collide globally', () => {
    for (const variant of ['active', 'populated', 'invalid-title', 'collision']) {
        const doc = blank();
        try {
            const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, id = createId(), placement = gap(doc);
            createDemoChapter(doc, id, { title: 'Later' }, placement, {});
            if (variant === 'populated')
                createDemoScreen(doc, createId(), { assetId: createId(), title: 'Image', altText: 'Image' }, 9, 7, { chapterId: id, previousScreenId: null, nextScreenId: null }, {});
            const map = chapters.get(id)!;
            map.set('deleted', true);
            if (variant !== 'active')
                (root.get('chapterOrder') as Y.Array<string>).delete(1, 1);
            if (variant === 'invalid-title')
                map.set('title', new Y.Text('\ud800'));
            if (variant === 'collision') {
                (root.get('screens') as Y.Map<unknown>).set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('Image')], ['assetId', createId()], ['altText', new Y.Text('Image')], ['width', 9], ['height', 7], ['fit', 'contain'], ['overlayOrder', new Y.Array<string>()], ['deleted', true]]));
            }
            expect(() => materializeDraft(doc)).toThrow();
        }
        finally {
            doc.destroy();
        }
    }
});
test('last visible Chapter, record cap and stale gap reject before mutation', () => {
    const doc = blank();
    try {
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, first = draft(doc).chapters[0]!.id;
        chapters.get(first)!.set('deleted', false);
        expect(() => removeDemoChapter(doc, first, { previousChapterId: null, nextChapterId: null }, {})).toThrow();
        for (let i = 1; i < 200; i++) {
            const id = createId();
            chapters.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('Retained')], ['screenOrder', new Y.Array<string>()], ['deleted', true]]));
        }
        expect(demoChapterRecords(doc)).toHaveLength(200);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => createDemoChapter(doc, createId(), { title: 'Too many' }, gap(doc), {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    finally {
        doc.destroy();
    }
});
import { buildCaptureDraft } from './index';
test('hidden Chapter bytes independently cross canonical cap beside visible Screens', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', Array.from({ length: 120 }, () => ({ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
        const set = (map: Y.Map<unknown>, keys: string[]) => keys.forEach(key => { const text = map.get(key) as Y.Text; text.delete(0, text.length); text.insert(0, '😀'.repeat(500)); });
        for (const map of (root.get('screens') as Y.Map<Y.Map<unknown>>).values())
            set(map, ['title', 'altText']);
        for (const map of (root.get('overlays') as Y.Map<Y.Map<unknown>>).values())
            set(map, ['title', 'accessibleText']);
        expect(materializeDraft(doc).kind).toBe('demo');
        for (let i = 1; i < 200; i++) {
            const id = createId();
            chapters.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('😀'.repeat(127) + 'x')], ['screenOrder', new Y.Array<string>()], ['deleted', true]]));
        }
        expect(Y.encodeStateAsUpdate(doc).byteLength).toBeLessThan(2 * 1024 * 1024);
        expect(() => materializeDraft(doc)).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('ordinary Chapter deletion wire reviews the concrete full unit without caller payload', () => {
    const id = createId(), p = { contentId: createId(), generation: 1, action: 'delete', chapterId: id, chapter: null, placement: { previousChapterId: null, nextChapterId: createId() }, expectedRevision: 7, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDemoChapterProposal(p as DemoChapterProposal & {
        contentId: string;
    }))).toEqual(p);
});
test('hidden populated Chapter owns ordered hidden Screens without exposing or duplicating them', () => {
    const doc = blank(), id = createId(), screenId = createId();
    try {
        createDemoChapter(doc, id, { title: 'Retained' }, gap(doc), {});
        createDemoScreen(doc, screenId, { assetId: createId(), title: 'Image', altText: 'Image' }, 9, 7, { chapterId: id, previousScreenId: null, nextScreenId: null }, {});
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
        doc.transact(() => { chapters.get(id)!.set('deleted', true); screens.get(screenId)!.set('deleted', true); (root.get('chapterOrder') as Y.Array<string>).delete(1, 1); });
        expect(draft(doc).chapters).toHaveLength(1);
        expect(demoChapterRecords(doc).find(r => r.id === id)!.chapter.screens[0]!.id).toBe(screenId);
    }
    finally {
        doc.destroy();
    }
});
import { deleteDemoChapter, restoreDeletedDemoChapter, deleteDemoScreen, hiddenDemoChapterOwner, demoChapterDeletionConsequences } from './index';
test('ordinary Chapter lifecycle retains exact captured unit and independent hidden Screens', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [0, 1].map(i => ({ assetId: createId(), width: 9, height: 7, instruction: `Guide ${i}`, altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), initial = draft(doc), id = initial.chapters[0]!.id, screens = root.get('screens') as Y.Map<Y.Map<unknown>>, chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
        const other = createId();
        createDemoChapter(doc, other, { title: 'Remaining' }, { previousChapterId: id, nextChapterId: null }, {});
        // This independently hidden captured Screen is not part of the deleted unit.
        const excluded = initial.chapters[0]!.screens[1]!.id, first = initial.chapters[0]!.screens[0]!.id;
        deleteDemoScreen(doc, excluded, { chapterId: id, previousScreenId: first, nextScreenId: null }, {});
        const before = draft(doc), gap = { previousChapterId: null, nextChapterId: other }, map = chapters.get(id)!, order = map.get('screenOrder'), child = screens.get(first)!;
        const identities = [map, map.get('title'), order, child, child.get('title'), child.get('altText'), child.get('overlayOrder')];
        const result = deleteDemoChapter(doc, id, gap, {});
        expect(result.chapter).toEqual(before.chapters[0]);
        expect(demoChapterRecords(doc).find(r => r.id === id)!.chapter).toEqual(before.chapters[0]!);
        expect(hiddenDemoChapterOwner(doc, first)).toBe(id);
        expect(hiddenDemoChapterOwner(doc, excluded)).toBeNull();
        expect(() => restoreDemoScreen(doc, first, { chapterId: other, previousScreenId: null, nextScreenId: null }, {})).toThrow();
        expect(() => restoreDemoChapter(doc, id, gap, {})).toThrow();
        restoreDeletedDemoChapter(doc, id, gap, {});
        expect(draft(doc)).toEqual(before);
        expect(screens.get(excluded)!.get('deleted')).toBe(true);
        expect([chapters.get(id), map.get('title'), map.get('screenOrder'), screens.get(first), child.get('title'), child.get('altText'), child.get('overlayOrder')]).toEqual(identities);
        expect(map.get('deleted')).toBe(false);
        expect(child.get('deleted')).toBe(false);
        const consequences = demoChapterDeletionConsequences(before, id, gap);
        expect(consequences.after.issues.map(i => i.type)).toEqual(['missing-start', 'no-reachable-finish']);
        expect(consequences.start).toEqual({ beforeScreenId: first, afterScreenId: null });
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => deleteDemoChapter(doc, other, { previousChapterId: null, nextChapterId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    finally {
        doc.destroy();
    }
});
test('hidden Chapter ownership rejects active exposure, duplicate owners and non-hidden ordered children', () => {
    for (const variant of ['expose', 'duplicate-owner', 'active-child']) {
        const doc = blank(), id = createId(), screenId = createId();
        try {
            createDemoChapter(doc, id, { title: 'Retained' }, gap(doc), {});
            createDemoScreen(doc, screenId, { assetId: createId(), title: 'Image', altText: 'Image' }, 9, 7, { chapterId: id, previousScreenId: null, nextScreenId: null }, {});
            const first = draft(doc).chapters[0]!.id;
            deleteDemoChapter(doc, id, { previousChapterId: first, nextChapterId: null }, {});
            const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
            if (variant === 'expose')
                (chapters.get(first)!.get('screenOrder') as Y.Array<string>).insert(0, [screenId]);
            if (variant === 'active-child')
                ((root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!).set('deleted', false);
            if (variant === 'duplicate-owner') {
                const other = createId(), order = new Y.Array<string>();
                order.insert(0, [screenId]);
                chapters.set(other, new Y.Map<unknown>([['id', other], ['title', new Y.Text('Other')], ['screenOrder', order], ['deleted', true]]));
            }
            expect(() => materializeDraft(doc)).toThrow();
        }
        finally {
            doc.destroy();
        }
    }
});
