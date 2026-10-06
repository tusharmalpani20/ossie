import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoHighlight, createDemoCta, removeDemoHighlight, createDemoChapter, deleteDemoChapter, decodeDraft } from './index';
import { getDraftHighlightSave, editDraftHighlightSave, validateDemoHighlightSave, canonicalDemoHighlightSave, type DemoHighlightSave } from './demo-highlight-save';
import { DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES, materializeDraft } from './draft-validation';
import { DRAFT_BODY_MAX_CHARACTERS } from './draft-body-validation';
const original: DemoHighlightSave = { title: 'Target', tooltip: 'Literal <b>tooltip</b>', rect: { x: .1, y: .2, width: .4, height: .3 }, style: 'outline', intensity: 'medium', color: 'primary' };
function fixture(gc = true) {
    const doc = new Y.Doc({ gc });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const read = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Demo required'); return d; }, chapter = read().chapters[0]!, screen = chapter.screens[0]!, guideId = screen.overlays[0]!.id, ctaId = createId(), id = createId();
    createDemoCta(doc, ctaId, { title: 'CTA', accessibleText: 'CTA', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } }, { screenId: screen.id, previousOverlayId: guideId, nextOverlayId: null }, {});
    const placement = { screenId: screen.id, previousOverlayId: guideId, nextOverlayId: ctaId };
    createDemoHighlight(doc, id, original, placement, {});
    const root = doc.getMap('draft'), map = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    return { doc, read, chapter, screen, guideId, ctaId, id, placement, root, map };
}
test('Save atomically changes six fields while retaining native containers, unchanged scalar Items and mixed order', () => {
    const f = fixture();
    try {
        const before = getDraftHighlightSave(f.doc, f.id), identities = [f.map, ...['title', 'tooltip', 'rect'].map(k => f.map.get(k))], rect = f.map.get('rect') as Y.Map<unknown>, oldY = rect._map.get('y')?.id, oldStyle = f.map._map.get('style')?.id, tooltipItems = (f.map.get('tooltip') as Y.Text)._start?.id, containerIds = ['title', 'tooltip', 'rect'].map(k => (f.map.get(k) as Y.AbstractType<unknown>)._item?.id), bytes = Y.encodeStateAsUpdate(f.doc);
        expect(editDraftHighlightSave(f.doc, f.id, before, {})).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        const next = { ...before, title: 'New title', rect: { ...before.rect, x: .3 } };
        expect(editDraftHighlightSave(f.doc, f.id, next, {})).toBe(true);
        next.rect.x = .5;
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual({ ...before, title: 'New title', rect: { ...before.rect, x: .3 } });
        expect([f.map, ...['title', 'tooltip', 'rect'].map(k => f.map.get(k))]).toEqual(identities);
        expect(rect._map.get('y')?.id).toEqual(oldY);
        expect(f.map._map.get('style')?.id).toEqual(oldStyle);
        expect((f.map.get('tooltip') as Y.Text)._start?.id).toEqual(tooltipItems);
        expect(['title', 'tooltip', 'rect'].map(k => (f.map.get(k) as Y.AbstractType<unknown>)._item?.id)).toEqual(containerIds);
        expect(f.read().chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([f.guideId, f.id, f.ctaId]);
        const copied = getDraftHighlightSave(f.doc, f.id);
        copied.rect.x = .7;
        expect(getDraftHighlightSave(f.doc, f.id).rect.x).toBe(.3);
    }
    finally {
        f.doc.destroy();
    }
});
test('full Save and own inverse restore exact retained whitespace and all visual payload', () => {
    const f = fixture();
    try {
        const title = f.map.get('title') as Y.Text;
        title.delete(0, title.length);
        title.insert(0, '  Literal target  ');
        const before = getDraftHighlightSave(f.doc, f.id), after: DemoHighlightSave = { title: 'Changed', tooltip: '', rect: { x: .3, y: .1, width: .4, height: .4 }, style: 'scrim', intensity: 'high', color: 'highlight' };
        expect(editDraftHighlightSave(f.doc, f.id, after, {})).toBe(true);
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(after);
        expect(editDraftHighlightSave(f.doc, f.id, before, {})).toBe(true);
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(before);
        expect(getDraftHighlightSave(f.doc, f.id).title).toBe('  Literal target  ');
        expect(editDraftHighlightSave(f.doc, f.id, after, {})).toBe(true);
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(after);
    }
    finally {
        f.doc.destroy();
    }
});
test('Save validates exact literal Unicode fields, semantic values and bounded geometry before any mutation', () => {
    const f = fixture();
    try {
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(validateDemoHighlightSave({ ...original, title: '😀'.repeat(1000), tooltip: '😀'.repeat(4000) }).title).toBe('😀'.repeat(1000));
        expect(canonicalDemoHighlightSave(original)).toBe('{"title":"Target","tooltip":"Literal <b>tooltip</b>","rect":{"x":0.1,"y":0.2,"width":0.4,"height":0.3},"style":"outline","intensity":"medium","color":"primary"}');
        for (const value of [{ ...original, title: ' ' }, { ...original, title: '😀'.repeat(1001) }, { ...original, tooltip: '😀'.repeat(4001) }, { ...original, tooltip: '\ud800' }, { ...original, tooltip: '\0' }, { ...original, rect: { ...original.rect, width: 0 } }, { ...original, rect: { ...original.rect, x: .9 } }, { ...original, rect: { ...original.rect, [Symbol('alias')]: true } }, { ...original, color: '#fff' }, { ...original, style: 'css' }, { ...original, intensity: 'maximum' }, { ...original, extra: true }, { ...original, [Symbol('alias')]: true }, { ...original, destination: { type: 'finish' } }])
            expect(() => editDraftHighlightSave(f.doc, f.id, value as never, {})).toThrow();
        expect(() => editDraftHighlightSave(f.doc, f.id, { ...original, title: 'Changed' }, null as never)).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('Save rejects Guide/CTA, hidden Highlight, hidden parent and mismatched owner without live writes', () => {
    for (const kind of ['guide', 'cta', 'hidden', 'parent', 'owner']) {
        const f = fixture();
        try {
            if (kind === 'hidden')
                removeDemoHighlight(f.doc, f.id, f.placement, {});
            if (kind === 'parent') {
                const other = createId();
                createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {});
                deleteDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {});
            }
            if (kind === 'owner')
                f.map.set('screenId', createId());
            const id = kind === 'guide' ? f.guideId : kind === 'cta' ? f.ctaId : f.id, bytes = Y.encodeStateAsUpdate(f.doc);
            expect(() => getDraftHighlightSave(f.doc, id)).toThrow();
            expect(() => editDraftHighlightSave(f.doc, id, { ...original, title: 'Changed' }, {})).toThrow();
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        finally {
            f.doc.destroy();
        }
    }
});
test('Save encoded overflow rejects before title or native scalar clock changes', () => {
    const f = fixture(false);
    try {
        const summary = f.root.get('summary') as Y.Text, padding = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(f.doc).byteLength - 200;
        summary.insert(0, 'x'.repeat(padding));
        summary.delete(0, padding);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(bytes.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
        expect(() => materializeDraft(f.doc)).not.toThrow();
        expect(() => editDraftHighlightSave(f.doc, f.id, { ...original, title: 'Changed title', tooltip: 'x'.repeat(3900), style: 'scrim' }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('Save retained canonical overflow rejects all label/style writes before touching the caller', () => {
    const f = fixture();
    try {
        const overlays = f.root.get('overlays') as Y.Map<Y.Map<unknown>>, guide = overlays.get(f.guideId)!, source = f.read().chapters[0]!.screens[0]!.overlays[0]!;
        if (source.type !== 'guide')
            throw Error('Guide required');
        const hidden: typeof source[] = [];
        for (let i = 0; i < 11; i++) {
            const id = createId(), copy = guide.clone();
            overlays.set(id, copy);
            copy.set('id', id);
            copy.set('screenId', f.screen.id);
            copy.set('deleted', true);
            hidden.push({ ...source, id });
        }
        let remaining = DRAFT_MAX_CANONICAL_BYTES - 200 - new TextEncoder().encode(JSON.stringify(materializeDraft(f.doc))).byteLength - new TextEncoder().encode(JSON.stringify(hidden)).byteLength;
        // Hidden native payload counts too; fill to a valid retained limit without exposing more Screens.
        for (const map of overlays.values())
            if (map.get('type') === 'guide') {
                const body = map.get('body') as Y.Text, count = Math.min(remaining, DRAFT_BODY_MAX_CHARACTERS);
                body.insert(0, 'x'.repeat(count));
                remaining -= count;
            }
        expect(remaining).toBe(0);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => materializeDraft(f.doc)).not.toThrow();
        expect(() => editDraftHighlightSave(f.doc, f.id, { ...original, title: 'Changed', tooltip: 'x'.repeat(3900), color: 'highlight' }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
