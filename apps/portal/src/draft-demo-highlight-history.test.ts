import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, createDemoScreen, createDemoHighlight, removeDemoHighlight, restoreDemoHighlight, decodeDraft, type DemoHighlightOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Expected Demo'); return d; };
    const screenId = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId: draft().chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), id = createId(), placement = { screenId, previousOverlayId: null, nextOverlayId: null };
    const operation = (revision: number, action: 'create' | 'delete' = 'create'): DemoHighlightOperation => ({ operationId: crypto.randomUUID(), action, highlightId: id, placement, highlightDigest: 'a'.repeat(64), generation: 1, revision, sourceOperationId: null });
    const close = () => { history.destroy(); actor.destroy(); doc.destroy(); };
    return { doc, draft, actor, history, id, placement, operation, close };
}
test.each(['create', 'delete'] as const)('Highlight %s and native Summary share actor chronology, immutable source orientation and latest-own guards', async (action) => {
    const f = fixture();
    try {
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own first');
        f.actor.stopCapturing();
        createDemoHighlight(f.doc, f.id, { title: 'Highlight', tooltip: 'Plain tooltip', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'outline', intensity: 'medium', color: 'primary' }, f.placement, {});
        if (action === 'delete')
            removeDemoHighlight(f.doc, f.id, f.placement, {});
        const op = f.operation(2, action), source = op.operationId;
        f.history.confirmDemoHighlight(op);
        f.history.confirmDemoHighlight(op);
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, containers = [map, map.get('title'), map.get('tooltip'), map.get('rect')];
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own last');
        f.actor.stopCapturing();
        let latest = source, revision = 2;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
            args[24] = async (entry, d, guard) => {
                expect(entry.action).toBe(action);
                expect(entry.sourceOperationId).toBe(source);
                expect(entry.highlightDigest).toBe(op.highlightDigest);
                expect(guard).toBe(latest);
                const restore = (d === 'undo') === (action === 'delete');
                if (restore)
                    restoreDemoHighlight(f.doc, f.id, entry.placement, {});
                else
                    removeDemoHighlight(f.doc, f.id, entry.placement, {});
                latest = crypto.randomUUID();
                return { ...entry, operationId: latest, action: restore ? 'restore' : 'remove', revision: ++revision };
            };
            return f.history.run(...args);
        };
        expect(f.history.undo).toHaveLength(3);
        await run('undo');
        expect(f.draft().summary).toBe('Own first');
        await run('undo');
        expect(map.get('deleted')).toBe(action === 'create');
        await run('undo');
        expect(f.draft().summary).toBe('');
        await run('redo');
        await run('redo');
        await run('redo');
        expect(f.draft().summary).toBe('Own last');
        expect(map.get('deleted')).toBe(action === 'delete');
        expect([map, map.get('title'), map.get('tooltip'), map.get('rect')]).toEqual(containers);
    }
    finally {
        f.close();
    }
});
test('Highlight originals copy caller data, reject inverse registration, bound actor100 and preserve failed inverse until Skip', async () => {
    const f = fixture();
    try {
        const r = f.operation(2), copy = structuredClone(r);
        f.history.confirmDemoHighlight(r);
        r.placement.screenId = createId();
        r.highlightDigest = 'b'.repeat(64);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoHighlight')
            throw Error('Expected Highlight');
        expect(entry.highlight.placement).toEqual(copy.placement);
        expect(entry.highlight.highlightDigest).toBe(copy.highlightDigest);
        expect(() => f.history.confirmDemoHighlight({ ...f.operation(3), action: 'remove', sourceOperationId: copy.operationId })).toThrow('original');
        for (let revision = 3; revision < 105; revision++)
            f.history.confirmDemoHighlight({ ...f.operation(revision), highlightId: createId() });
        expect(f.history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[24] = async () => { throw Error('Peer Highlight changed'); };
        await expect(f.history.run(...args)).rejects.toThrow('Peer Highlight changed');
        expect(f.history.undo).toHaveLength(100);
        f.history.skip('undo');
        expect(f.history.undo).toHaveLength(99);
    }
    finally {
        f.close();
    }
});

test('a later own deletion advances the guard for the earlier creation without changing either root', async () => {
    const f = fixture();
    try {
        createDemoHighlight(f.doc, f.id, {title: 'Highlight', tooltip: 'Plain tooltip', rect: {x: .2, y: .3, width: .4, height: .1}, style: 'outline', intensity: 'medium', color: 'primary'}, f.placement, {});
        const created = f.operation(2), deleted = f.operation(3, 'delete');
        f.history.confirmDemoHighlight(created); removeDemoHighlight(f.doc, f.id, f.placement, {}); f.history.confirmDemoHighlight(deleted);
        let latest = deleted.operationId;
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => {throw Error('Unexpected Document move');}];
        args[24] = async (entry, _direction, guard) => {
            expect(guard).toBe(latest);
            expect(entry.sourceOperationId).toBe(entry.action === 'delete' ? deleted.operationId : created.operationId);
            if (entry.action === 'delete') restoreDemoHighlight(f.doc, f.id, entry.placement, {});
            else removeDemoHighlight(f.doc, f.id, entry.placement, {});
            latest = crypto.randomUUID();
            return {...entry, operationId: latest, action: entry.action === 'delete' ? 'restore' : 'remove', revision: 4};
        };
        await f.history.run(...args); await f.history.run(...args);
        expect(f.history.undo).toHaveLength(0); expect(f.history.redo).toHaveLength(2);
    } finally {f.close();}
});
