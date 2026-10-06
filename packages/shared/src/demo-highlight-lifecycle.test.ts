import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoHighlight, createDemoCta, createDemoScreen, decodeDraft, type DemoHighlightInput } from './index';
import { removeDemoHighlight, restoreDemoHighlight, deleteDemoHighlight, restoreDeletedDemoHighlight } from './demo-highlight-lifecycle';
import { DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES, materializeDraft } from './draft-validation';
import { DRAFT_BODY_MAX_CHARACTERS } from './draft-body-validation';
const input: DemoHighlightInput = { title: 'Target', tooltip: 'Literal <b>tooltip</b>', rect: { x: .1, y: .2, width: .4, height: .3 }, style: 'scrim', intensity: 'low', color: 'highlight' };
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const read = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Demo required'); return d; }, screen = read().chapters[0]!.screens[0]!, guideId = screen.overlays[0]!.id, ctaId = createId(), id = createId();
    createDemoCta(doc, ctaId, { title: 'CTA', accessibleText: 'CTA', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } }, { screenId: screen.id, previousOverlayId: guideId, nextOverlayId: null }, {});
    const placement = { screenId: screen.id, previousOverlayId: guideId, nextOverlayId: ctaId };
    createDemoHighlight(doc, id, input, placement, {});
    const root = doc.getMap('draft'), map = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    return { doc, read, screen, guideId, ctaId, id, placement, root, map };
}
test('Create and Delete inverses retain full payload, owner, native text/rect containers and unrelated mixed order', () => {
    const f = fixture();
    try {
        const before = f.read(), identities = [f.map._item!.id, ...['title', 'tooltip', 'rect'].map(k => (f.map.get(k) as Y.AbstractType<unknown>)._item!.id)], payload = before.chapters[0]!.screens[0]!.overlays[1]!;
        if(payload.type!=="highlight")throw Error("Highlight required");
        for (const [hide, show] of [[removeDemoHighlight, restoreDemoHighlight], [deleteDemoHighlight, restoreDeletedDemoHighlight]]) {
            expect(hide!(f.doc, f.id, f.placement, {})).toEqual({ highlight: payload, placement: f.placement });
            expect(f.map.get('deleted')).toBe(true);
            expect(f.map.get('screenId')).toBe(f.screen.id);
            expect(f.read().chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([f.guideId, f.ctaId]);
            expect(show!(f.doc, f.id, f.placement, {})).toEqual({ highlight: payload, placement: f.placement });
            expect(f.read()).toEqual(before);
            expect([f.map._item!.id, ...['title', 'tooltip', 'rect'].map(k => (f.map.get(k) as Y.AbstractType<unknown>)._item!.id)]).toEqual(identities);
        }
    }
    finally {
        f.doc.destroy();
    }
});
test('wrong kinds, changed gaps and hidden parent reject without caller mutations', () => {
    const f = fixture();
    try {
        let before = Y.encodeStateAsUpdate(f.doc);
        for (const id of [f.guideId, f.ctaId])
            for (const change of [removeDemoHighlight, restoreDemoHighlight])
                expect(() => change(f.doc, id, f.placement, {})).toThrow();
        expect(() => removeDemoHighlight(f.doc, f.id, { ...f.placement, previousOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        removeDemoHighlight(f.doc, f.id, f.placement, {});
        before = Y.encodeStateAsUpdate(f.doc);
        expect(() => restoreDemoHighlight(f.doc, f.id, { ...f.placement, nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        const chapter = (f.root.get('chapters') as Y.Map<Y.Map<unknown>>).get(f.read().chapters[0]!.id)!;
        (chapter.get('screenOrder') as Y.Array<string>).delete(0, 1);
        (f.root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!.set('deleted', true);
        before = Y.encodeStateAsUpdate(f.doc);
        expect(() => restoreDemoHighlight(f.doc, f.id, f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    finally {
        f.doc.destroy();
    }
});
test('restoring at encoded budget rejects before native mutation', () => {
    const f = fixture();
    let padded: Y.Doc | undefined;
    try {
        removeDemoHighlight(f.doc, f.id, f.placement, {});
        const source = Y.encodeStateAsUpdate(f.doc);
        let padding = DRAFT_MAX_STATE_BYTES - source.byteLength;
        for (let i = 0; i < 5; i++) {
            padded?.destroy();
            padded = new Y.Doc({ gc: false });
            Y.applyUpdate(padded, source);
            padded.clientID = f.doc.clientID;
            const summary = padded.getMap('draft').get('summary') as Y.Text;
            summary.insert(0, 'x'.repeat(padding));
            summary.delete(0, padding);
            const diff = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(padded).byteLength;
            if (!diff)
                break;
            padding += diff;
        }
        const before = Y.encodeStateAsUpdate(padded!);
        expect(before.byteLength).toBe(DRAFT_MAX_STATE_BYTES);
        expect(() => materializeDraft(padded!)).not.toThrow();
        expect(() => restoreDemoHighlight(padded!, f.id, f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(padded!)).toEqual(before);
    }
    finally {
        padded?.destroy();
        f.doc.destroy();
    }
});
test('hiding a Highlight at canonical budget rejects before retained state grows', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Near limit', '', Array.from({ length: 12 }, () => ({ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), screen = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, order = screen[1].get('overlayOrder') as Y.Array<string>, id = createId(), placement = { screenId: screen[0], previousOverlayId: order.get(0), nextOverlayId: null };
        createDemoHighlight(doc, id, input, placement, {});
        let remaining = DRAFT_MAX_CANONICAL_BYTES - new TextEncoder().encode(JSON.stringify(materializeDraft(doc))).byteLength;
        for (const map of (root.get('overlays') as Y.Map<Y.Map<unknown>>).values())
            if (map.get('type') === 'guide') {
                const count = Math.min(remaining, DRAFT_BODY_MAX_CHARACTERS);
                (map.get('body') as Y.Text).insert(0, 'x'.repeat(count));
                remaining -= count;
            }
        expect(remaining).toBe(0);
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => materializeDraft(doc)).not.toThrow();
        expect(() => removeDemoHighlight(doc, id, placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
test('retained restore refuses a different native Screen owner without repairing ownership or copying payload', () => {
    const f = fixture();
    try {
        removeDemoHighlight(f.doc, f.id, f.placement, {});
        const chapterId = f.read().chapters[0]!.id, other = createId();
        createDemoScreen(f.doc, other, { assetId: createId(), title: 'Other', altText: 'Other screenshot' }, 800, 600, { chapterId, previousScreenId: f.screen.id, nextScreenId: null }, {});
        f.map.set('screenId', other);
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => materializeDraft(f.doc)).not.toThrow();
        expect(() => restoreDemoHighlight(f.doc, f.id, f.placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        expect(f.map.get('screenId')).toBe(other);
    }
    finally {
        f.doc.destroy();
    }
});
