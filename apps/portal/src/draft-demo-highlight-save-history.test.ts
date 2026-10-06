import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, createDemoScreen, createDemoHighlight, removeDemoHighlight, restoreDemoHighlight, editDraftHighlightSave, getDraftHighlightSave, type DemoHighlightSaveOperation, type DemoHighlightOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const root = doc.getMap('draft'), chapterId = [...(root.get('chapters') as Y.Map<unknown>).keys()][0]!, screenId = createId(), id = createId(), placement = { screenId, previousOverlayId: null, nextOverlayId: null };
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId, previousScreenId: null, nextScreenId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    createDemoHighlight(doc, id, { title: 'Highlight', tooltip: 'Plain tooltip', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'outline', intensity: 'medium', color: 'primary' }, placement, {});
    const before = getDraftHighlightSave(doc, id), after = { ...structuredClone(before), style: 'scrim' as const };
    const receipt = (revision = 3): DemoHighlightSaveOperation => ({ operationId: crypto.randomUUID(), action: 'change', highlightId: id, before: structuredClone(before), after: structuredClone(after), sourceOperationId: null, generation: 1, revision });
    return { doc, id, placement, actor, history, before, after, receipt, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
test('Save history composes lifecycle and native chronology while preserving peer prose and original bundles', async () => {
    const f = fixture();
    try {
        const creation: DemoHighlightOperation = { operationId: crypto.randomUUID(), action: 'create', highlightId: f.id, placement: f.placement, highlightDigest: 'a'.repeat(64), generation: 1, revision: 2, sourceOperationId: null };
        f.history.confirmDemoHighlight(creation);
        const source = f.receipt();
        editDraftHighlightSave(f.doc, f.id, source.after, {});
        f.history.confirmDemoHighlightSave(source);
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own Summary');
        f.actor.stopCapturing();
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, rect = map.get('rect'), tooltip = map.get('tooltip');
        (f.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer ');
        let latest = source.operationId, lifeLatest = creation.operationId, revision = 3;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document action'); }];
            args[24] = async (entry, d, guard) => { expect(guard).toBe(lifeLatest); expect(entry.sourceOperationId).toBe(creation.operationId); if (d === 'undo')
                removeDemoHighlight(f.doc, f.id, f.placement, {});
            else
                restoreDemoHighlight(f.doc, f.id, f.placement, {}); lifeLatest = crypto.randomUUID(); return { ...entry, operationId: lifeLatest, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[25] = async (entry, d, guard) => { expect(guard).toBe(latest); expect(entry.sourceOperationId).toBe(source.operationId); expect(entry.before).toEqual(f.before); expect(entry.after).toEqual(f.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftHighlightSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, operationId: latest, action: d, before, after, revision: ++revision }; };
            return f.history.run(...args);
        };
        for (let i = 0; i < 3; i++)
            await run('undo');
        expect(map.get('deleted')).toBe(true);
        for (let i = 0; i < 3; i++)
            await run('redo');
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(f.after);
        expect((map.get('title') as Y.Text).toString()).toBe(f.after.title);
        expect((f.doc.getMap('draft').get('summary') as Y.Text).toString()).toBe('Peer Own Summary');
        expect(map.get('rect')).toBe(rect);
        expect(map.get('tooltip')).toBe(tooltip);
    }
    finally {
        f.close();
    }
});
test('Save sources copy bundles, deduplicate, bound actor100 and retain conflicts until explicit Skip', async () => {
    const f = fixture();
    try {
        const source = f.receipt(), original = structuredClone(source);
        f.history.confirmDemoHighlightSave(source);
        f.history.confirmDemoHighlightSave(source);
        source.before.style = 'scrim';
        expect(f.history.undo).toHaveLength(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoHighlightSave')
            throw Error('Expected Save');
        expect(entry.save.before).toEqual(original.before);
        for (let revision = 4; revision < 108; revision++)
            f.history.confirmDemoHighlightSave(f.receipt(revision));
        expect(f.history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[25] = async () => { throw Error('Foreign Save barrier'); };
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
test('two Saves on one Highlight follow the latest inverse UUID across repeated Undo/Redo', async () => {
    const f = fixture();
    try {
        const first = f.receipt(), second = { ...f.receipt(4), before: structuredClone(first.after), after: { ...structuredClone(first.after), rect: { ...first.after.rect, x: .1 } } };
        editDraftHighlightSave(f.doc, f.id, first.after, {});
        f.history.confirmDemoHighlightSave(first);
        editDraftHighlightSave(f.doc, f.id, second.after, {});
        f.history.confirmDemoHighlightSave(second);
        let latest = second.operationId, revision = 4;
        for (const direction of ['undo', 'undo', 'redo', 'redo', 'undo', 'redo'] as const) {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected'); }];
            args[25] = async (entry, d, guard) => { expect(guard).toBe(latest); const source = entry.sourceOperationId === first.operationId ? first : second; expect(entry.before).toEqual(source.before); expect(entry.after).toEqual(source.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftHighlightSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, action: d, operationId: latest, before, after, revision: ++revision }; };
            await f.history.run(...args);
        }
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(second.after);
    }
    finally {
        f.close();
    }
});

test('native, lifecycle and Save share one actor100 bound, with independent receipt families', () => {
    const f = fixture();
    try {
        const life = (revision: number): DemoHighlightOperation => ({
            operationId: crypto.randomUUID(), action: 'create', highlightId: createId(),
            placement: f.placement, highlightDigest: 'c'.repeat(64),
            sourceOperationId: null, generation: 1, revision,
        });
        const original = life(3), save = f.receipt(3);
        f.history.confirmDemoHighlight(original);
        f.history.confirmDemoHighlightSave(save);
        f.history.confirmDemoHighlight(original);
        f.history.confirmDemoHighlightSave(save);
        expect(f.history.undo.map(entry => entry.type)).toEqual(['demoHighlight', 'demoHighlightSave']);
        for (let revision = 4; revision <= 43; revision++) {
            f.actor.edit({type: 'draft', field: 'summary'}, `Own ${revision}`);
            f.actor.stopCapturing();
            f.history.confirmDemoHighlight(life(revision));
            f.history.confirmDemoHighlightSave(f.receipt(revision));
        }
        expect(f.history.undo).toHaveLength(100);
        expect(f.history.undo.filter(entry => entry.type === 'native')).toHaveLength(33);
        expect(f.history.undo.filter(entry => entry.type === 'demoHighlight')).toHaveLength(33);
        expect(f.history.undo.filter(entry => entry.type === 'demoHighlightSave')).toHaveLength(34);
        expect(f.actor.manager.undoStack).toHaveLength(33);
    } finally { f.close(); }
});

test.each(['native', 'lifecycle', 'save'] as const)('new %s action clears Highlight Save redo without resurrecting an old receipt', async kind => {
    const f = fixture();
    try {
        const source = f.receipt();
        editDraftHighlightSave(f.doc, f.id, source.after, {});
        f.history.confirmDemoHighlightSave(source);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected Document action'); }];
        args[25] = async entry => {
            editDraftHighlightSave(f.doc, f.id, entry.before, {});
            return {...entry, operationId: crypto.randomUUID(), action: 'undo', before: entry.after, after: entry.before, revision: 4};
        };
        await f.history.run(...args);
        expect(f.history.redo).toHaveLength(1);
        if (kind === 'native') f.actor.edit({type: 'draft', field: 'summary'}, 'New edit');
        if (kind === 'lifecycle') f.history.confirmDemoHighlight({
            operationId: crypto.randomUUID(), action: 'delete', highlightId: f.id,
            placement: f.placement, highlightDigest: 'd'.repeat(64),
            generation: 1, revision: 5, sourceOperationId: null,
        });
        if (kind === 'save') f.history.confirmDemoHighlightSave(f.receipt(5));
        expect(f.history.redo).toHaveLength(0);
        const count = f.history.undo.length;
        f.history.confirmDemoHighlightSave(source);
        expect(f.history.undo).toHaveLength(count);
        expect(() => f.history.confirmDemoHighlightSave({...f.receipt(6),action:'undo',sourceOperationId:source.operationId})).toThrow('original');
    } finally { f.close(); }
});
