import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, decodeDraft, createId, type DemoCtaSave, type DemoCtaSaveOperation } from '@ossie/shared';
import { DraftDemoCtaSaveController } from './draft-demo-cta-save-controller';
import { DraftSessionHistory } from './draft-session-history';
import { createDraftDemoCtaSaveActions } from './draft-demo-cta-save-actions';
import { createDraftDemoCtaActions } from './draft-demo-cta-actions';
import { DraftDemoCtaController } from './draft-demo-cta-controller';
import { createDraftGuidePointActions } from './draft-guide-point-actions';
import { draftActionsUnresolved } from './draft-actions-state';
const before: DemoCtaSave = { rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'primary', destination: { type: 'finish' } }, after: DemoCtaSave = { ...before, style: 'neutral' };
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 640, height: 480, instruction: 'Guide', altText: 'Screen', sourceUrl: null, click: { x: .5, y: .5 } }]).state); const undo = new ActorDraftUndo(doc), history = new DraftSessionHistory(undo, () => { }), args = [createId(), 1, doc, {} as never, () => { }, async () => { }, () => true, async () => { }] as const; const demoCtaSaves = new DraftDemoCtaSaveController(...args), demoCtas = new DraftDemoCtaController(...args); const room = { doc, content: { generation: 1 }, denied: false, stale: false, undo, history, demoCtaSaves, demoCtas }; return { room, close() { demoCtaSaves.destroy(); demoCtas.destroy(); history.destroy(); undo.destroy(); doc.destroy(); } }; }
test.each(['pending', 'unknown'] as const)('Save %s excludes lifecycle/native readiness; lifecycle also excludes Save', state => {
    const f = fixture(), saves = createDraftDemoCtaSaveActions(() => f.room), lifecycle = createDraftDemoCtaActions(() => f.room);
    return (async () => { try {
        const draft = decodeDraft(Y.encodeStateAsUpdate(f.room.doc));
        if (draft.kind !== 'demo')
            throw Error('Expected Demo');
        const id = draft.chapters[0]!.screens[0]!.overlays[0]!.id, points = createDraftGuidePointActions(() => f.room), review = points.getGuidePointReview(id)!;
        expect(review).not.toBeNull();
        const baseline = Y.encodeStateAsUpdate(f.room.doc);
        f.room.demoCtaSaves.view[state] = true;
        expect(() => points.applyGuidePoint(id, review, { x: .7, y: .5 })).toThrow('Resolve the current Draft action');
        expect(Y.encodeStateAsUpdate(f.room.doc)).toEqual(baseline);
        expect(draftActionsUnresolved(f.room)).toBe(true);
        await expect(lifecycle.reviewDemoCtaDeletion(createId())).rejects.toThrow('Resolve the current Draft action');
        f.room.demoCtaSaves.view[state] = false;
        f.room.demoCtas.view[state] = true;
        await expect(saves.changeDemoCtaSave(createId(), before, after, 1)).rejects.toThrow('Resolve the current Draft action');
        expect(f.room.history.undo).toHaveLength(0);
    }
    finally {
        f.close();
    } })();
});
test('late success from replaced room cannot register into either actor chronology', async () => {
    const f = fixture(), g = fixture();
    let room: typeof f.room | null = f.room, resolve!: (receipt: DemoCtaSaveOperation) => void;
    f.room.demoCtaSaves.change = () => new Promise(done => { resolve = done; });
    const actions = createDraftDemoCtaSaveActions(() => room), id = createId();
    try {
        const result = actions.changeDemoCtaSave(id, before, after, 1);
        room = g.room;
        resolve({ operationId: crypto.randomUUID(), action: 'change', ctaId: id, before, after, sourceOperationId: null, generation: 1, revision: 2 });
        await expect(result).rejects.toThrow('The Draft changed');
        expect(f.room.history.undo).toHaveLength(0);
        expect(g.room.history.undo).toHaveLength(0);
    }
    finally {
        f.close();
        g.close();
    }
});
test('same-room confirmed Save registers once and Check only delegates recovery', async () => {
    const f = fixture(), id = createId(), receipt: DemoCtaSaveOperation = { operationId: crypto.randomUUID(), action: 'change', ctaId: id, before, after, sourceOperationId: null, generation: 1, revision: 2 };
    let changes = 0, checks = 0;
    f.room.demoCtaSaves.change = async () => { changes++; return receipt; };
    f.room.demoCtaSaves.check = async () => { checks++; };
    const actions = createDraftDemoCtaSaveActions(() => f.room);
    try {
        await actions.changeDemoCtaSave(id, before, after, 1);
        await actions.changeDemoCtaSave(id, before, after, 1);
        await actions.checkDemoCtaSave();
        expect(changes).toBe(2);
        expect(checks).toBe(1);
        expect(f.room.history.undo).toHaveLength(1);
    }
    finally {
        f.close();
    }
});
