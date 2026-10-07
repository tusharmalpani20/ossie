import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoGuide, deleteDemoGuide } from './index';
import type { DemoDraft } from './draft-types';
import { replaceDemoScreenImage, restoreDemoScreenImage } from './demo-screen-replacement';
function fixture(gc = true) {
    const doc = new Y.Doc({ gc });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 450, instruction: 'Open', altText: 'Original', sourceUrl: null, click: { x: .2, y: .62 } }]).state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const screen = () => {const value=draft().chapters[0]!.screens[0]!;if('cardKind' in value)throw Error('Expected screenshot');return value;};
    const map = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(screen().id)!, guides = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    const first = guides.get(screen().overlays[0]!.id)!;
    first.set('body', new Y.Text('  Padded\n🐙 body  '));
    first.set('bubblePlacement', 'left');
    first.set('pointerVisible', false);
    const hiddenId = createId();
    createDemoGuide(doc, hiddenId, { title: 'Hidden', accessibleText: 'Hidden', point: { x: 0, y: 1 }, destination: { type: 'finish' } }, { screenId: screen().id, previousGuideId: screen().overlays[0]!.id, nextGuideId: null }, {});
    deleteDemoGuide(doc, hiddenId, { screenId: screen().id, previousGuideId: screen().overlays[0]!.id, nextGuideId: null }, {});
    return { doc, screen, map, guides, first, hidden: guides.get(hiddenId)!, next: { assetId: createId(), altText: 'Portrait destination', width: 360, height: 720, fit: 'contain' as const, keepGuides: true } };
}
test.each([true, false])('replacement and inverse preserve reviewed crop ownership with keepGuides=%s', keepGuides => {
    const f = fixture(false);
    try {
        const crop = { x: .25, y: .2, width: .5, height: .4 };
        f.map.set('crop', crop);
        const original = f.screen(), cropItem = f.map._map.get('crop')!.id;
        const hidden = f.hidden.toJSON();
        const result = replaceDemoScreenImage(f.doc, original.id, original, { ...f.next, keepGuides }, {});
        expect(result.after.crop).toEqual(crop);
        expect(f.screen()).toEqual(result.after);
        expect(f.map._map.get('crop')!.id).toEqual(cropItem);
        expect(f.map.get('crop')).toBe(crop);
        expect(result.after.overlays).toEqual(keepGuides ? original.overlays : []);
        restoreDemoScreenImage(f.doc, original.id, result.after, original, {});
        expect(f.screen()).toEqual(original);
        expect(f.map._map.get('crop')!.id).toEqual(cropItem);
        expect(f.hidden.toJSON()).toEqual(hidden);
    } finally { f.doc.destroy(); }
});
test('image inverse cannot add, clear or change a crop it does not own', () => {
    const f = fixture(false);
    try {
        const original = f.screen();
        const changed = replaceDemoScreenImage(f.doc, original.id, original, f.next, {}).after;
        const crop = { x: .25, y: .2, width: .5, height: .4 };
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => restoreDemoScreenImage(f.doc, original.id, changed, { ...original, crop }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        // A later crop is independent state; an older image operation must not clear it.
        f.map.set('crop', crop);
        const current = f.screen(), croppedBytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => restoreDemoScreenImage(f.doc, original.id, current, original, {})).toThrow();
        expect(() => restoreDemoScreenImage(f.doc, original.id, current, { ...original, crop: { ...crop, x: .2 } }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(croppedBytes);
    } finally { f.doc.destroy(); }
});
test('keep changes only reviewed image and alt; native source and Guide containers remain intact', () => {
    const f = fixture();
    try {
        const before = f.screen(), containers = [f.map, f.map.get('altText'), f.map.get('overlayOrder'), f.first, f.first.get('point'), f.first.get('body')], hidden = f.hidden.toJSON();
        const result = replaceDemoScreenImage(f.doc, before.id, before, f.next, {});
        expect(result).toEqual({ before, after: { ...before, assetId: f.next.assetId, altText: f.next.altText, width: 360, height: 720 } });
        expect(f.screen()).toEqual(result.after);
        [f.map, f.map.get('altText'), f.map.get('overlayOrder'), f.first, f.first.get('point'), f.first.get('body')].forEach((value, index) => expect(value).toBe(containers[index]));
        expect(f.hidden.toJSON()).toEqual(hidden);
        expect(f.first.has('deleted')).toBe(false);
        const restored = restoreDemoScreenImage(f.doc, before.id, result.after, before, {});
        expect(restored.after).toEqual(before);
        expect(f.screen()).toEqual(before);
    } finally {
        f.doc.destroy();
    }
});
test('remove adopts captured ownership; inverse restores exact visible Guides without exposing independently hidden children', () => {
    const f = fixture(false);
    try {
        const before = f.screen();
        const hidden = f.hidden.toJSON(), hiddenOwnership = [...f.hidden._map].map(([key, item]) => [key, item.id]);
        const order = f.map.get('overlayOrder'), first = f.first;
        const result = replaceDemoScreenImage(f.doc, before.id, before, { ...f.next, keepGuides: false }, {});
        expect(result.after.overlays).toEqual([]);
        expect(first.get('deleted')).toBe(true);
        expect(first.get('screenId')).toBe(before.id);
        expect(f.hidden.toJSON()).toEqual(hidden);
        restoreDemoScreenImage(f.doc, before.id, result.after, before, {});
        expect(f.screen()).toEqual(before);
        expect(f.map.get('overlayOrder')).toBe(order);
        expect(f.guides.get(before.overlays[0]!.id)).toBe(first);
        expect(first.get('deleted')).toBe(false);
        expect(f.hidden.toJSON()).toEqual(hidden);
        restoreDemoScreenImage(f.doc, before.id, before, result.after, {});
        expect(f.screen()).toEqual(result.after);
        expect(f.doc.gc).toBe(false);
        expect([...f.hidden._map].map(([key, item]) => [key, item.id])).toEqual(hiddenOwnership);
    } finally {
        f.doc.destroy();
    }
});
test('stale source and malformed replacement reject before any caller mutation', () => {
    const f = fixture();
    try {
        const before = f.screen(), bytes = Y.encodeStateAsUpdate(f.doc);
        for (const value of [{ ...f.next, width: 0 }, { ...f.next, height: 32769 }, { ...f.next, assetId: 'bad' }, { ...f.next, altText: ' ' }, { ...f.next, altText: '\ud800' }, { ...f.next, fit: 'cover' }, { ...f.next, keepGuides: 1 }, { ...f.next, extra: true }, { ...f.next, assetId: before.assetId }]) {
            expect(() => replaceDemoScreenImage(f.doc, before.id, before, value as any, {})).toThrow();
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        expect(() => replaceDemoScreenImage(f.doc, before.id, { ...before, title: 'Stale' }, f.next, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {
        f.doc.destroy();
    }
});
test('inverse rejects changed retained payload, altered title and invented membership atomically', () => {
    const f = fixture();
    try {
        const original = f.screen(), changed = replaceDemoScreenImage(f.doc, original.id, original, { ...f.next, keepGuides: false }, {}).after;
        const guide = original.overlays[0]!; if (guide.type !== 'guide') throw Error('Fixture Guide required');
        for (const target of [{ ...original, title: 'Overwrite title' }, { ...original, overlays: [{ ...guide, body: 'Overwrite body' }] }, { ...original, overlays: [{ ...original.overlays[0]!, id: createId() }] }]) {
            const bytes = Y.encodeStateAsUpdate(f.doc);
            expect(() => restoreDemoScreenImage(f.doc, original.id, changed, target, {})).toThrow();
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
    } finally {
        f.doc.destroy();
    }
});
test('mixed captured and managed visible Guides retain full order, payload and unrelated scalar ownership across remove and inverse', () => {
    const f = fixture();
    try {
        const id = createId();
        createDemoGuide(f.doc, id, { title: 'Managed', accessibleText: 'Managed action', point: { x: 1, y: 0 }, destination: { type: 'finish' } }, { screenId: f.screen().id, previousGuideId: f.screen().overlays[0]!.id, nextGuideId: null }, {});
        const original = f.screen(), order = f.map.get('overlayOrder') as Y.Array<string>, managed = f.guides.get(id)!;
        const widthItem = f.map._map.get('width')!.id, fitItem = f.map._map.get('fit')!.id;
        const sameDimensions = { ...f.next, width: original.width, height: original.height };
        const kept = replaceDemoScreenImage(f.doc, original.id, original, sameDimensions, {}).after;
        expect(f.map._map.get('width')!.id).toEqual(widthItem);
        expect(f.map._map.get('fit')!.id).toEqual(fitItem);
        expect(f.first.has('deleted')).toBe(false);
        const removed = replaceDemoScreenImage(f.doc, original.id, kept, { ...f.next, assetId: createId(), keepGuides: false }, {}).after;
        expect(order.toArray()).toEqual([]);
        expect(f.first.get('deleted')).toBe(true);
        expect(managed.get('deleted')).toBe(true);
        restoreDemoScreenImage(f.doc, original.id, removed, kept, {});
        expect(f.screen()).toEqual(kept);
        expect(order.toArray()).toEqual(original.overlays.map(guide => guide.id));
        expect(f.guides.get(id)).toBe(managed);
        expect(f.guides.get(original.overlays[0]!.id)).toBe(f.first);
    } finally {
        f.doc.destroy();
    }
});
test('large retained deleted text fails encoded budget preflight without mutating caller', () => {
    const f = fixture(false);
    try {
        // Long editing history can exceed the encoded budget despite a small visible label.
        const text = f.map.get('altText') as Y.Text;
        const original = f.screen(), count = 2 * 1024 * 1024 - Y.encodeStateAsUpdate(f.doc).byteLength - 80;
        text.insert(text.length, 'x'.repeat(count));
        text.delete('Original'.length, count);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(bytes.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024);
        expect(() => replaceDemoScreenImage(f.doc, original.id, original, { ...f.next, keepGuides: false }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {
        f.doc.destroy();
    }
});
