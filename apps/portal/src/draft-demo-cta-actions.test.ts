import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createDemoScreen, createDemoGuide, createDemoCta, createId, decodeDraft, canonicalInitialDemoCta, type DemoCtaInput, type DemoCtaPlacement } from '@ossie/shared';
import { api } from './api';
import { DraftDemoCtaController } from './draft-demo-cta-controller';
import { DraftDemoGuideController } from './draft-demo-guide-controller';
import { createDraftDemoCtaActions } from './draft-demo-cta-actions';
import { createDraftDemoGuideActions } from './draft-demo-guide-actions';
import { DraftSessionHistory } from './draft-session-history';
import { draftActionsUnresolved } from './draft-actions-state';
import { demoCtaDigest } from './draft-demo-cta-result';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Expected Demo'); return d; };
    const screenId = createId(), guideId = createId(), id = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId: draft().chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
    createDemoGuide(doc, guideId, { title: 'Guide', accessibleText: 'Target', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId, previousGuideId: null, nextGuideId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), content = { id: createId(), projectId: createId(), kind: 'demo' as const, generation: 1, revision: 3 }, placement: DemoCtaPlacement = { screenId, previousOverlayId: guideId, nextOverlayId: null }, input: DemoCtaInput = { title: 'CTA', accessibleText: 'CTA target', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } };
    const current = () => ({ content, draft: draft(), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation: null });
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    createDemoCta(copy, id, input, placement, {});
    const receipt = async (uuid: string) => ({ ...current(), content: { ...content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: uuid, action: 'create' as const, ctaId: id, placement, ctaDigest: await demoCtaDigest(canonicalInitialDemoCta(id, input)), sourceOperationId: null, generation: 1, revision: 4 } });
    const close = () => { history.destroy(); actor.destroy(); copy.destroy(); doc.destroy(); };
    return { doc, draft, actor, history, content, placement, input, id, guideId, current, receipt, close };
}
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++)
    await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }
for (const phase of ['pending', 'unknown'] as const)
    test(`CTA ${phase} blocks actual Guide actions and the common action gate, with optional partial rooms preserved`, async () => {
        const f = fixture();
        let requests = 0;
        const request = (async () => { requests++; throw Error('Unexpected request'); }) as typeof api;
        const args = [f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request] as const;
        const demoCtas = new DraftDemoCtaController(...args), demoGuides = new DraftDemoGuideController(...args), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoCtas, demoGuides };
        try {
            demoCtas.view[phase] = true;
            expect(draftActionsUnresolved(room)).toBe(true);
            expect(draftActionsUnresolved({})).toBe(false);
            const guides = createDraftDemoGuideActions(() => room), ctas = createDraftDemoCtaActions(() => room);
            await expect(guides.reviewDemoGuideInsertion({ screenId: f.placement.screenId, previousGuideId: f.guideId, nextGuideId: null })).rejects.toThrow('Resolve');
            await expect(guides.reviewDemoGuideDeletion(f.guideId)).rejects.toThrow('Resolve');
            await expect(ctas.createDemoCta(f.input, f.placement, 3)).rejects.toThrow('Resolve');
            demoCtas.view[phase] = false;
            demoGuides.view[phase] = true;
            await expect(ctas.reviewDemoCtaInsertion(f.placement)).rejects.toThrow('Resolve');
            expect(requests).toBe(0);
            expect(f.history.undo).toHaveLength(0);
        }
        finally {
            demoCtas.destroy();
            demoGuides.destroy();
            f.close();
        }
    });
test('one lost CTA response recovered by exact GET registers original history once', async () => {
    const f = fixture();
    let posts = 0, gets = 0, uuid = '';
    const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${f.content.id}`)
            return f.current();
        if (body) {
            posts++;
            uuid = path.split('/').at(-1)!;
            throw Error('Lost response');
        }
        gets++;
        expect(path).toBe(`/api/contents/${f.content.id}/demo-cta-operations/${uuid}?generation=1`);
        return f.receipt(uuid);
    }) as typeof api;
    const demoCtas = new DraftDemoCtaController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoCtas }, actions = createDraftDemoCtaActions(() => room);
    const outcome = actions.createDemoCta(f.input, f.placement, 3);
    try {
        await until(() => demoCtas.view.unknown);
        expect(f.history.undo).toHaveLength(0);
        await actions.checkDemoCta();
        expect(await outcome).toBe(f.id);
        expect(f.history.undo).toHaveLength(1);
        await actions.checkDemoCta();
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoCta')
            throw Error('Expected CTA');
        expect(entry.cta.sourceOperationId).toBe(uuid);
        expect(entry.cta.action).toBe('create');
    }
    finally {
        demoCtas.destroy();
        f.close();
    }
});
test('mutable caller and retired room cannot register a late CTA receipt or merge old bytes', async () => {
    const f = fixture();
    let entered = false, retired = false, release!: () => void;
    const held = new Promise<void>(r => release = r);
    const request = (async (path: string, body?: unknown) => { if (!body)
        return f.current(); entered = true; await held; return f.receipt(path.split('/').at(-1)!); }) as typeof api;
    const demoCtas = new DraftDemoCtaController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request, () => { }, () => !retired), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoCtas }, actions = createDraftDemoCtaActions(() => retired ? null : room), before = Y.encodeStateAsUpdate(f.doc), input = structuredClone(f.input), placement = structuredClone(f.placement), outcome = actions.createDemoCta(input, placement, 3).catch(e => e);
    input.rect.width = .1;
    input.style = 'neutral';
    placement.previousOverlayId = null;
    try {
        await until(() => entered);
        retired = true;
        release();
        expect(await outcome).toBeInstanceOf(Error);
        expect(f.history.undo).toHaveLength(0);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    finally {
        release();
        demoCtas.destroy();
        f.close();
    }
});
