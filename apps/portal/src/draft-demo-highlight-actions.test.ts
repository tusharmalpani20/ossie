import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createDemoScreen, createDemoGuide, createDemoHighlight, createId, decodeDraft, canonicalInitialDemoHighlight, type DemoHighlightInput, type DemoHighlightPlacement } from '@ossie/shared';
import { api } from './api';
import { DraftDemoHighlightController } from './draft-demo-highlight-controller';
import { DraftDemoGuideController } from './draft-demo-guide-controller';
import { createDraftDemoHighlightActions } from './draft-demo-highlight-actions';
import { createDraftDemoGuideActions } from './draft-demo-guide-actions';
import { DraftSessionHistory } from './draft-session-history';
import { draftActionsUnresolved } from './draft-actions-state';
import { demoHighlightDigest } from './draft-demo-highlight-result';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Expected Demo'); return d; };
    const screenId = createId(), guideId = createId(), id = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId: draft().chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
    createDemoGuide(doc, guideId, { title: 'Guide', accessibleText: 'Target', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId, previousGuideId: null, nextGuideId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), content = { id: createId(), projectId: createId(), kind: 'demo' as const, title:'Demo',generation: 1, revision: 3 }, placement: DemoHighlightPlacement = { screenId, previousOverlayId: guideId, nextOverlayId: null }, input: DemoHighlightInput = {title:'Highlight',tooltip:'Highlight target',rect:{x:.2,y:.3,width:.4,height:.1},style:'outline',intensity:'medium',color:'primary'};
    const current = () => ({ content, draft: draft(), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation: null });
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    createDemoHighlight(copy, id, input, placement, {});
    const receipt = async (uuid: string) => ({ ...current(),draft:decodeDraft(Y.encodeStateAsUpdate(copy)), content: { ...content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: uuid, action: 'create' as const, highlightId: id, placement, highlightDigest: await demoHighlightDigest(canonicalInitialDemoHighlight(id, input)), sourceOperationId: null, generation: 1, revision: 4 } });
    const close = () => { history.destroy(); actor.destroy(); copy.destroy(); doc.destroy(); };
    return { doc, draft, actor, history, content, placement, input, id, guideId, current, receipt, close };
}
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++)
    await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }
for (const phase of ['pending', 'unknown'] as const)
    test(`Highlight ${phase} blocks actual Guide actions and the common action gate, with optional partial rooms preserved`, async () => {
        const f = fixture();
        let requests = 0;
        const request = (async () => { requests++; throw Error('Unexpected request'); }) as typeof api;
        const args = [f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request] as const;
        const demoHighlights = new DraftDemoHighlightController(...args), demoGuides = new DraftDemoGuideController(...args), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoHighlights, demoGuides };
        try {
            demoHighlights.view[phase] = true;
            expect(draftActionsUnresolved(room)).toBe(true);
            expect(draftActionsUnresolved({})).toBe(false);
            const guides = createDraftDemoGuideActions(() => room), highlights = createDraftDemoHighlightActions(() => room);
            await expect(guides.reviewDemoGuideInsertion({ screenId: f.placement.screenId, previousGuideId: f.guideId, nextGuideId: null })).rejects.toThrow('Resolve');
            await expect(guides.reviewDemoGuideDeletion(f.guideId)).rejects.toThrow('Resolve');
            await expect(highlights.createDemoHighlight(f.input, f.placement, 3)).rejects.toThrow('Resolve');
            demoHighlights.view[phase] = false;
            demoGuides.view[phase] = true;
            await expect(highlights.reviewDemoHighlightInsertion(f.placement)).rejects.toThrow('Resolve');
            expect(requests).toBe(0);
            expect(f.history.undo).toHaveLength(0);
        }
        finally {
            demoHighlights.destroy();
            demoGuides.destroy();
            f.close();
        }
    });
test('one lost Highlight response recovered by exact GET registers original history once', async () => {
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
        expect(path).toBe(`/api/contents/${f.content.id}/demo-highlight-operations/${uuid}?generation=1`);
        return f.receipt(uuid);
    }) as typeof api;
    const demoHighlights = new DraftDemoHighlightController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoHighlights }, actions = createDraftDemoHighlightActions(() => room);
    const outcome = actions.createDemoHighlight(f.input, f.placement, 3);
    try {
        await until(() => demoHighlights.view.unknown);
        expect(f.history.undo).toHaveLength(0);
        await actions.checkDemoHighlight();
        expect(await outcome).toBe(f.id);
        expect(f.history.undo).toHaveLength(1);
        await actions.checkDemoHighlight();
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoHighlight')
            throw Error('Expected Highlight');
        expect(entry.highlight.sourceOperationId).toBe(uuid);
        expect(entry.highlight.action).toBe('create');
    }
    finally {
        demoHighlights.destroy();
        f.close();
    }
});
test('mutable caller and retired room cannot register a late Highlight receipt or merge old bytes', async () => {
    const f = fixture();
    let entered = false, retired = false, release!: () => void;
    const held = new Promise<void>(r => release = r);
    const request = (async (path: string, body?: unknown) => { if (!body)
        return f.current(); entered = true; await held; return f.receipt(path.split('/').at(-1)!); }) as typeof api;
    const demoHighlights = new DraftDemoHighlightController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request, () => { }, () => !retired), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoHighlights }, actions = createDraftDemoHighlightActions(() => retired ? null : room), before = Y.encodeStateAsUpdate(f.doc), input = structuredClone(f.input), placement = structuredClone(f.placement), outcome = actions.createDemoHighlight(input, placement, 3).catch(e => e);
    input.rect.width = .1;
    input.style = 'scrim';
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
        demoHighlights.destroy();
        f.close();
    }
});
