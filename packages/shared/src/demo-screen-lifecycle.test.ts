import type {DemoOverlay} from "./draft-types";
function requireGuide(overlay:DemoOverlay){if(overlay.type!=="guide")throw Error("Expected captured Guide");return overlay;}
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft } from './index';
test('hidden retained Demo Screen validates while its original Guide and media stay encoded', () => {
    const seed = buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Open', altText: 'Workspace', sourceUrl: null, click: { x: .25, y: .5 } }]);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, seed.state);
        const root = doc.getMap('draft');
        const chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
        const screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
        const screen = [...screens.values()][0]!;
        screen.set('deleted', true);
        ([...chapters.values()][0]!.get('screenOrder') as Y.Array<string>).delete(0, 1);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        expect(draft.kind).toBe('demo');
        if (draft.kind !== 'demo')
            throw new Error('Expected Demo');
        expect(draft.chapters[0]!.screens).toEqual([]);
        expect(screens.size).toBe(1);
        expect((root.get('overlays') as Y.Map<unknown>).size).toBe(1);
    }
    finally {
        doc.destroy();
    }
});
import { buildBlankDraft, getDraftLabel, demoScreenRecords, demoScreenPlacement, createDemoScreen, removeDemoScreen, restoreDemoScreen, canonicalInitialDemoScreen, canonicalDemoScreenProposal, type DemoScreenProposal } from './index';
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state); return doc; }
function gap(doc: Y.Doc) {
    const d = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (d.kind !== 'demo')
        throw new Error();
    return { chapterId: d.chapters[0]!.id, previousScreenId: null, nextScreenId: null };
}
test('Screen lifecycle retains exact map and label/order identity, normalized initial digest and precise gap', () => {
    const doc = blank(), id = createId(), input = { assetId: createId(), title: '  Workspace  ', altText: '  Purple workspace  ' }, placement = gap(doc);
    try {
        createDemoScreen(doc, id, input, 1600, 900, placement, {});
        const screens = doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>, screen = screens.get(id)!, parts = ['title', 'altText', 'overlayOrder'].map(k => screen.get(k));
        const d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw new Error();
        expect(demoScreenPlacement(d, id)).toEqual(placement);
        expect(canonicalInitialDemoScreen(id, input, 1600, 900)).toBe(JSON.stringify({ id, title: 'Workspace', assetId: input.assetId, altText: 'Purple workspace', width: 1600, height: 900, fit: 'contain', overlays: [] }));
        removeDemoScreen(doc, id, placement, {});
        expect(demoScreenRecords(doc)[0]).toMatchObject({ id, managed: true, deleted: true });
        expect(() => getDraftLabel(doc, { type: 'screen', id, field: 'title' })).toThrow();
        restoreDemoScreen(doc, id, placement, {});
        expect(screens.get(id)).toBe(screen);
        expect(parts.every((value, index) => screen.get(['title', 'altText', 'overlayOrder'][index]!) === value)).toBe(true);
        expect(demoScreenRecords(doc)[0]!.screen.overlays).toEqual([]);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => removeDemoScreen(doc, id, { ...placement, previousScreenId: createId() }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    finally {
        doc.destroy();
    }
});
test('Screen wire accepts only normalized exact creation and source-linked inverses', () => {
    const doc = blank();
    try {
        const p: DemoScreenProposal & {
            contentId: string;
        } = { contentId: createId(), generation: 1, action: 'create', screenId: null, screen: { assetId: createId(), title: ' Title ', altText: ' Description ' }, placement: gap(doc), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDemoScreenProposal(p)).screen.title).toBe('Title');
        for (const bad of [{ ...p, title: 'extra' }, { ...p, screen: { ...p.screen, altText: ' ' } }, { ...p, screen: { ...p.screen, title: '\ud800' } }, { ...p, screen: { ...p.screen, width: 9 } }, { ...p, placement: { ...p.placement, chapterId: [p.placement.chapterId] } }, { ...p, action: 'remove', screenId: createId(), screen: null, expectedRevision: null }])
            expect(() => canonicalDemoScreenProposal(bad as typeof p)).toThrow();
        const inverse = { ...p, action: 'remove' as const, screenId: createId(), screen: null, expectedRevision: null, sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID() };
        expect(JSON.parse(canonicalDemoScreenProposal(inverse)).sourceOperationId).toBe(inverse.sourceOperationId);
    }
    finally {
        doc.destroy();
    }
});
test('hidden Screen cannot also appear in a Chapter order', () => {
    const doc = blank();
    try {
        const id = createId(), p = gap(doc);
        createDemoScreen(doc, id, { assetId: createId(), title: 'Screen', altText: 'Image' }, 9, 7, p, {});
        const root = doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(id)!;
        screen.set('deleted', true);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hidden Screen aggregate bytes count with zero visible Screens', () => {
    const actions = Array.from({ length: 140 }, () => ({ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }));
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', actions).state);
        const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, label = '😀'.repeat(500);
        ([...(root.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!.get('screenOrder') as Y.Array<string>).delete(0, 140);
        const change = (record: Y.Map<unknown>, fields: string[]) => fields.forEach(field => { const value = record.get(field) as Y.Text; value.delete(0, value.length); value.insert(0, label); });
        let index = 0;
        for (const screen of screens.values()) {
            screen.set('deleted', true);
            if (index++ < 120) {
                change(screen, ['title', 'altText']);
                const guide = overlays.get((screen.get('overlayOrder') as Y.Array<string>).get(0)!)!;
                change(guide, ['title', 'accessibleText']);
            }
        }
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).kind).toBe('demo');
        for (const screen of [...screens.values()].slice(120)) {
            change(screen, ['title', 'altText']);
            change(overlays.get((screen.get('overlayOrder') as Y.Array<string>).get(0)!)!, ['title', 'accessibleText']);
        }
        expect(Y.encodeStateAsUpdate(doc).byteLength).toBeLessThan(2 * 1024 * 1024);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('Screen IDs cannot collide with Chapters, and retained Screens count toward the record cap', () => {
    const doc = blank();
    try {
        const p = gap(doc), input = { assetId: createId(), title: 'Screen', altText: 'Image' };
        expect(() => createDemoScreen(doc, p.chapterId, input, 9, 7, p, {})).toThrow();
        const screens = doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;
        for (let i = 0; i < 200; i++) {
            const id = createId();
            screens.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('Screen')], ['assetId', input.assetId], ['altText', new Y.Text('Image')], ['width', 9], ['height', 7], ['fit', 'contain'], ['overlayOrder', new Y.Array<string>()], ['deleted', true]]));
        }
        expect(demoScreenRecords(doc)).toHaveLength(200);
        expect(() => createDemoScreen(doc, createId(), input, 9, 7, p, {})).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hiding a terminal Screen never rewrites an earlier captured Next destination', () => {
    const actions = Array.from({ length: 2 }, () => ({ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }));
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', actions).state);
        const d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw new Error();
        const id = d.chapters[0]!.screens[1]!.id;
        (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.set('deleted', false);
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => removeDemoScreen(doc, id, demoScreenPlacement(d, id), {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        expect(requireGuide(d.chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual({ type: 'next' });
    }
    finally {
        doc.destroy();
    }
});
test('restoring a Next Guide before trailing empty Chapters rejects a terminal route before mutation', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', Array.from({ length: 2 }, () => ({ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, screens = root.get('screens') as Y.Map<Y.Map<unknown>>, chapter = [...chapters.values()][0]!, order = chapter.get('screenOrder') as Y.Array<string>, nextId = order.get(0)!, finishId = order.get(1)!;
        order.delete(0, 1);
        screens.get(nextId)!.set('deleted', true);
        const empty = createId();
        chapters.set(empty, new Y.Map<unknown>([['id', empty], ['title', new Y.Text('Empty')], ['screenOrder', new Y.Array<string>()]]));
        (root.get('chapterOrder') as Y.Array<string>).push([empty]);
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => restoreDemoScreen(doc, nextId, { chapterId: chapter.get('id') as string, previousScreenId: finishId, nextScreenId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
test('ordinary Screen delete wire binds a concrete reviewed target without changing insertion bytes', () => {
    const doc = blank();
    try {
        const placement = gap(doc), p = { contentId: createId(), generation: 1, action: 'delete', screenId: createId(), screen: null, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDemoScreenProposal(p as unknown as DemoScreenProposal & {
            contentId: string;
        }))).toEqual(p);
    }
    finally {
        doc.destroy();
    }
});
import { deleteDemoScreen, restoreDeletedDemoScreen, editDraftLabel, demoScreenDeletionConsequences } from './index';
test('ordinary deletion adopts captured native units and restores full padded labels and Guides', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }]).state);
        let d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw Error();
        const id = d.chapters[0]!.screens[0]!.id;
        editDraftLabel(doc, { type: 'screen', id, field: 'title' }, '  Padded  ', {});
        d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw Error();
        const original = d.chapters[0]!.screens[0]!, placement = demoScreenPlacement(d, id), root = doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(id)!, guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(original.overlays[0]!.id)!, parts = [screen, guide].flatMap(record => [...record].filter(([, value]) => value instanceof Y.AbstractType).map(([field, value]) => ({ record, field, value })));
        const deleted = deleteDemoScreen(doc, id, placement, {});
        expect(deleted.screen).toEqual(original);
        expect(demoScreenRecords(doc)[0]).toMatchObject({ managed: true, deleted: true, screen: original });
        expect(demoScreenDeletionConsequences(d, id, placement).after.startScreenId).toBeNull();
        restoreDeletedDemoScreen(doc, id, placement, {});
        expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(d);
        for (const { record, field, value } of parts)
            expect(record.get(field)).toBe(value);
    }
    finally {
        doc.destroy();
    }
});
test('ordinary terminal deletion preserves Next for repair while insertion history still refuses it', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', Array.from({ length: 2 }, () => ({ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const d = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (d.kind !== 'demo')
            throw Error();
        const last = d.chapters[0]!.screens[1]!, first = d.chapters[0]!.screens[0]!, p = demoScreenPlacement(d, last.id);
        const consequences = demoScreenDeletionConsequences(d, last.id, p);
        expect(consequences.nextChanges).toEqual([{ chapterId: p.chapterId, screenId: first.id, overlayId: first.overlays[0]!.id, beforeScreenId: last.id, afterScreenId: null }]);
        expect(consequences.after.issues).toEqual([{ type: 'terminal-next', chapterId: p.chapterId, screenId: first.id, overlayId: first.overlays[0]!.id },{type:'no-reachable-finish',chapterId:p.chapterId,screenId:first.id,overlayId:null}]);
        deleteDemoScreen(doc, last.id, p, {});
        const current = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (current.kind !== 'demo')
            throw Error();
        deleteDemoScreen(doc, first.id, demoScreenPlacement(current, first.id), {});
        restoreDeletedDemoScreen(doc, first.id, { chapterId: p.chapterId, previousScreenId: null, nextScreenId: null }, {});
        expect(demoScreenRecords(doc).find(r => r.id === first.id)!.screen).toEqual(first);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc)).kind).toBe('demo');
        expect(() => restoreDemoScreen(doc, last.id, { chapterId: p.chapterId, previousScreenId: createId(), nextScreenId: null }, {})).toThrow();
    }
    finally {
        doc.destroy();
    }
});
