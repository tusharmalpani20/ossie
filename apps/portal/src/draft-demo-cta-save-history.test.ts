import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, createDemoScreen, createDemoCta, removeDemoCta, restoreDemoCta, editDraftCtaSave, getDraftCtaSave, type DemoCtaSaveOperation, type DemoCtaOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const root = doc.getMap('draft'), chapterId = [...(root.get('chapters') as Y.Map<unknown>).keys()][0]!, screenId = createId(), id = createId(), placement = { screenId, previousOverlayId: null, nextOverlayId: null };
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId, previousScreenId: null, nextScreenId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    createDemoCta(doc, id, { title: 'CTA', accessibleText: 'Finish Demo', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } }, placement, {});
    const before = getDraftCtaSave(doc, id), after = { ...structuredClone(before), style: 'neutral' as const };
    const receipt = (revision = 3): DemoCtaSaveOperation => ({ operationId: crypto.randomUUID(), action: 'change', ctaId: id, before: structuredClone(before), after: structuredClone(after), sourceOperationId: null, generation: 1, revision });
    return { doc, id, placement, actor, history, before, after, receipt, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
test('Save history composes lifecycle and native chronology while preserving peer labels and original bundles', async () => {
    const f = fixture();
    try {
        const creation: DemoCtaOperation = { operationId: crypto.randomUUID(), action: 'create', ctaId: f.id, placement: f.placement, ctaDigest: 'a'.repeat(64), generation: 1, revision: 2, sourceOperationId: null };
        f.history.confirmDemoCta(creation);
        const source = f.receipt();
        editDraftCtaSave(f.doc, f.id, source.after, {});
        f.history.confirmDemoCtaSave(source);
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own Summary');
        f.actor.stopCapturing();
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, rect = map.get('rect'), destination = map.get('destination');
        (map.get('title') as Y.Text).insert(0, 'Peer ');
        let latest = source.operationId, lifeLatest = creation.operationId, revision = 3;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document action'); }];
            args[22] = async (entry, d, guard) => { expect(guard).toBe(lifeLatest); expect(entry.sourceOperationId).toBe(creation.operationId); if (d === 'undo')
                removeDemoCta(f.doc, f.id, f.placement, {});
            else
                restoreDemoCta(f.doc, f.id, f.placement, {}); lifeLatest = crypto.randomUUID(); return { ...entry, operationId: lifeLatest, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[23] = async (entry, d, guard) => { expect(guard).toBe(latest); expect(entry.sourceOperationId).toBe(source.operationId); expect(entry.before).toEqual(f.before); expect(entry.after).toEqual(f.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftCtaSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, operationId: latest, action: d, before, after, revision: ++revision }; };
            return f.history.run(...args);
        };
        for (let i = 0; i < 3; i++)
            await run('undo');
        expect(map.get('deleted')).toBe(true);
        for (let i = 0; i < 3; i++)
            await run('redo');
        expect(getDraftCtaSave(f.doc, f.id)).toEqual(f.after);
        expect((map.get('title') as Y.Text).toString()).toBe('Peer CTA');
        expect((f.doc.getMap('draft').get('summary') as Y.Text).toString()).toBe('Own Summary');
        expect(map.get('rect')).toBe(rect);
        expect(map.get('destination')).toBe(destination);
    }
    finally {
        f.close();
    }
});
test('Save sources copy bundles, deduplicate, bound actor100 and retain conflicts until explicit Skip', async () => {
    const f = fixture();
    try {
        const source = f.receipt(), original = structuredClone(source);
        f.history.confirmDemoCtaSave(source);
        f.history.confirmDemoCtaSave(source);
        source.before.style = 'neutral';
        expect(f.history.undo).toHaveLength(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoCtaSave')
            throw Error('Expected Save');
        expect(entry.save.before).toEqual(original.before);
        for (let revision = 4; revision < 108; revision++)
            f.history.confirmDemoCtaSave(f.receipt(revision));
        expect(f.history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[23] = async () => { throw Error('Foreign Save barrier'); };
        await expect(f.history.run(...args)).rejects.toThrow('Foreign Save barrier');
        expect(f.history.undo).toHaveLength(100);
        expect(f.history.unavailable).toBe('Foreign Save barrier The action remains in history; you can explicitly skip it.');
        f.history.skip('undo');
        expect(f.history.undo).toHaveLength(99);
    }
    finally {
        f.close();
    }
});
test('two Saves on one CTA follow the latest inverse UUID across repeated Undo/Redo', async () => {
    const f = fixture();
    try {
        const first = f.receipt(), second = { ...f.receipt(4), before: structuredClone(first.after), after: { ...structuredClone(first.after), rect: { ...first.after.rect, x: .1 } } };
        editDraftCtaSave(f.doc, f.id, first.after, {});
        f.history.confirmDemoCtaSave(first);
        editDraftCtaSave(f.doc, f.id, second.after, {});
        f.history.confirmDemoCtaSave(second);
        let latest = second.operationId, revision = 4;
        for (const direction of ['undo', 'undo', 'redo', 'redo', 'undo', 'redo'] as const) {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected'); }];
            args[23] = async (entry, d, guard) => { expect(guard).toBe(latest); const source = entry.sourceOperationId === first.operationId ? first : second; expect(entry.before).toEqual(source.before); expect(entry.after).toEqual(source.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftCtaSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, action: d, operationId: latest, before, after, revision: ++revision }; };
            await f.history.run(...args);
        }
        expect(getDraftCtaSave(f.doc, f.id)).toEqual(second.after);
    }
    finally {
        f.close();
    }
});
