import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoCta, removeDemoCta, deleteDemoChapter, createDemoChapter, decodeDraft } from './index';
import { getDraftCtaSave, editDraftCtaSave, type DemoCtaSave } from './demo-cta-save';
import { DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES } from './draft-validation';
function fixture(gc = true) {
    const doc = new Y.Doc({ gc });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const read = () => { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo')
        throw Error('Expected Demo'); return draft; };
    const chapter = read().chapters[0]!, screen = chapter.screens[0]!, guideId = screen.overlays[0]!.id, id = createId(), placement = { screenId: screen.id, previousOverlayId: guideId, nextOverlayId: null };
    createDemoCta(doc, id, { title: 'CTA label', accessibleText: 'CTA target', rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'primary', destination: { type: 'finish' } }, placement, {});
    const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    return { doc, read, id, map, placement, guideId, chapter, screen };
}
test('Save edits only changed retained fields and returns false for an exact no-op', () => {
    const f = fixture();
    try {
        const before = getDraftCtaSave(f.doc, f.id), containers = [f.map, f.map.get('rect'), f.map.get('destination'), f.map.get('title'), f.map.get('accessibleText')], titleItem = (f.map.get('title') as Y.Text)._item?.id, oldStyle = f.map._map.get('style')?.id;
        expect(editDraftCtaSave(f.doc, f.id, before, {})).toBe(false);
        const input: DemoCtaSave = { ...before, rect: { ...before.rect, x: .4 }, destination: { type: 'screen', screenId: createId() } };
        expect(editDraftCtaSave(f.doc, f.id, input, {})).toBe(true);
        input.rect.x = .5;
        input.destination = { type: 'finish' };
        expect(getDraftCtaSave(f.doc, f.id).rect.x).toBe(.4);
        expect(f.map._map.get('style')?.id).toEqual(oldStyle);
        expect([f.map, f.map.get('rect'), f.map.get('destination'), f.map.get('title'), f.map.get('accessibleText')]).toEqual(containers);
        expect((f.map.get('title') as Y.Text)._item?.id).toEqual(titleItem);
        const changed = getDraftCtaSave(f.doc, f.id);
        changed.rect.x = .6;
        expect(getDraftCtaSave(f.doc, f.id).rect.x).toBe(.4);
        expect(f.read().chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([f.guideId, f.id]);
    }
    finally {
        f.doc.destroy();
    }
});
test('Guide, independently hidden CTA, hidden parent and mismatched native owner reject unchanged', () => {
    for (const kind of ['guide', 'hidden', 'parent', 'owner'] as const) {
        const f = fixture();
        try {
            if (kind === 'hidden')
                removeDemoCta(f.doc, f.id, f.placement, {});
            if (kind === 'parent') {
                const other = createId();
                createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {});
                deleteDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {});
            }
            if (kind === 'owner')
                f.map.set('screenId', createId());
            const bytes = Y.encodeStateAsUpdate(f.doc), id = kind === 'guide' ? f.guideId : f.id;
            expect(() => getDraftCtaSave(f.doc, id)).toThrow();
            expect(() => editDraftCtaSave(f.doc, id, { rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'neutral', destination: { type: 'finish' } }, {})).toThrow();
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        finally {
            f.doc.destroy();
        }
    }
});
test('invalid geometry, style, destination, shape and origin never mutate the caller', () => {
    const f = fixture();
    try {
        const original = getDraftCtaSave(f.doc, f.id), bytes = Y.encodeStateAsUpdate(f.doc);
        for (const value of [{ ...original, rect: { ...original.rect, width: 0 } }, { ...original, rect: { ...original.rect, x: .9 } }, { ...original, style: 'css' }, { ...original, extra: true }, { ...original, [Symbol('alias')]: true }, { ...original, rect: { ...original.rect, [Symbol('alias')]: true } }, { ...original, destination: { type: 'finish', [Symbol('alias')]: true } }, { ...original, destination: { type: 'url', url: 'javascript:alert(1)' } }])
            expect(() => editDraftCtaSave(f.doc, f.id, value as never, {})).toThrow();
        expect(() => editDraftCtaSave(f.doc, f.id, { ...original, style: 'neutral' }, null as never)).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('destination changes retain tombstones and preserve exact orphaned/literal URL routes', () => {
    const f = fixture();
    try {
        const before = getDraftCtaSave(f.doc, f.id), destination = f.map.get('destination') as Y.Map<unknown>, orphan = createId();
        editDraftCtaSave(f.doc, f.id, { ...before, destination: { type: 'screen', screenId: orphan } }, {});
        editDraftCtaSave(f.doc, f.id, before, {});
        expect(destination.has('screenId')).toBe(false);
        expect(destination._map.has('screenId')).toBe(true);
        const url = 'https://EXAMPLE.test:443/path?q=%2F#Target';
        editDraftCtaSave(f.doc, f.id, { ...before, destination: { type: 'url', url } }, {});
        expect(getDraftCtaSave(f.doc, f.id).destination).toEqual({ type: 'url', url });
    }
    finally {
        f.doc.destroy();
    }
});
test('encoded-state overflow rejects before writes, using the original gc and client clock', () => {
    const f = fixture(false);
    try {
        const summary = f.doc.getMap('draft').get('summary') as Y.Text, padding = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(f.doc).byteLength - 200;
        f.doc.transact(() => { summary.insert(0, 'x'.repeat(padding)); summary.delete(0, padding); });
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(bytes.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
        expect(f.read().summary).toBe('');
        const next = { ...getDraftCtaSave(f.doc, f.id), destination: { type: 'url' as const, url: 'https://example.test/' + 'a'.repeat(1900) } };
        expect(() => editDraftCtaSave(f.doc, f.id, next, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('retained canonical overflow includes hidden Overlay payloads and rejects before actual writes', () => {
    const f = fixture();
    try {
        const active = f.read(), cta = active.chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)!, guide = active.chapters[0]!.screens[0]!.overlays.find(o => o.id === f.guideId)!;
        if (cta.type !== 'cta' || guide.type !== 'guide')
            throw Error('Expected mixed Overlays');
        const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength, baseBytes = size(active), target = DRAFT_MAX_CANONICAL_BYTES - 200;
        const hidden: import('./draft-types').DemoOverlay[] = [], overlays = f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
        const retainedId = createId(), retained = f.map.clone();
        overlays.set(retainedId, retained);
        retained.set('id', retainedId);
        retained.set('deleted', true);
        hidden.push({ ...cta, id: retainedId });
        const add = (body: string) => {
            const id = createId(), payload = { ...guide, id, title: 'x', accessibleText: 'x', body };
            hidden.push(payload);
            const map = overlays.get(f.guideId)!.clone();
            overlays.set(id, map);
            map.set('id', id);
            map.set('screenId', f.screen.id);
            map.set('deleted', true);
            map.set('title', new Y.Text('x'));
            map.set('accessibleText', new Y.Text('x'));
            map.set('body', new Y.Text(body));
        };
        const full = size({ ...guide, id: createId(), title: 'x', accessibleText: 'x', body: 'x'.repeat(20000) });
        while (target - baseBytes - size(hidden) > full + 1)
            add('x'.repeat(20000));
        const remaining = target - baseBytes - size(hidden), overhead = size({ ...guide, id: createId(), title: 'x', accessibleText: 'x', body: '' }) + 1;
        if (remaining >= overhead)
            add('x'.repeat(remaining - overhead));
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
        expect(f.read()).toEqual(active);
        const next = { ...getDraftCtaSave(f.doc, f.id), destination: { type: 'url' as const, url: 'https://example.test/' + 'a'.repeat(1900) } };
        expect(() => editDraftCtaSave(f.doc, f.id, next, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    finally {
        f.doc.destroy();
    }
});

test('informational Guide destinations do not silently turn CTA buttons into no-action controls', () => {
    const f = fixture();
    try {
        const before = getDraftCtaSave(f.doc, f.id), bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => editDraftCtaSave(f.doc, f.id, { ...before, destination: { type: 'none' } }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        expect(() => createDemoCta(f.doc, createId(), { title: 'No action', accessibleText: 'No action', rect: before.rect, style: before.style, destination: { type: 'none' } }, { ...f.placement, previousOverlayId: f.id }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally { f.doc.destroy(); }
});
