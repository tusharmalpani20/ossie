import { legacyParagraph } from './test-legacy-body';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createDemoScreen, createDemoGuide, createDemoTextNote, removeDemoTextNote, demoTextNoteRecords, createId, decodeDraft, canonicalInitialDemoTextNote, type DemoTextNoteInput, type DemoTextNotePlacement } from '@ossie/shared';
import { api } from './api';
import { DraftDemoTextNoteController } from './draft-demo-text-note-controller';
import { DraftDemoGuideController } from './draft-demo-guide-controller';
import { createDraftDemoTextNoteActions } from './draft-demo-text-note-actions';
import { createDraftDemoGuideActions } from './draft-demo-guide-actions';
import { DraftSessionHistory } from './draft-session-history';
import { draftActionsUnresolved } from './draft-actions-state';
import { demoTextNoteDigest } from './draft-demo-text-note-result';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Expected Demo'); return d; };
    const screenId = createId(), guideId = createId(), id = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId: draft().chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
    createDemoGuide(doc, guideId, { title: 'Guide', accessibleText: 'Target', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId, previousGuideId: null, nextGuideId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), content = { id: createId(), projectId: createId(), kind: 'demo' as const, title:'Demo',generation: 1, revision: 3 }, placement: DemoTextNotePlacement = { screenId, previousOverlayId: guideId, nextOverlayId: null }, input: DemoTextNoteInput = {title:'Text note',rect:{x:.2,y:.3,width:.4,height:.1}};
    const current = () => ({ content, draft: draft(), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation: null });
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    createDemoTextNote(copy, id, input, placement, {});
    const receipt = async (uuid: string) => ({ ...current(),draft:decodeDraft(Y.encodeStateAsUpdate(copy)), content: { ...content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: uuid, action: 'create' as const, noteId: id, placement, noteDigest: await demoTextNoteDigest(canonicalInitialDemoTextNote(id, input)), sourceOperationId: null, generation: 1, revision: 4 } });
    const close = () => { history.destroy(); actor.destroy(); copy.destroy(); doc.destroy(); };
    return { doc, draft, actor, history, content, placement, input, id, guideId, current, receipt, copy, close };
}
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++)
    await new Promise(r => setTimeout(r, 1)); expect(fn()).toBe(true); }
for (const phase of ['pending', 'unknown'] as const)
    test(`Text note ${phase} blocks own actions and respects pending Guide actions, with optional partial rooms preserved`, async () => {
        const f = fixture();
        let requests = 0;
        const request = (async () => { requests++; throw Error('Unexpected request'); }) as typeof api;
        const args = [f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request] as const;
        const demoTextNotes = new DraftDemoTextNoteController(...args), demoGuides = new DraftDemoGuideController(...args), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoTextNotes, demoGuides };
        try {
            demoTextNotes.view[phase] = true;
            expect(draftActionsUnresolved(room)).toBe(true);
            expect(draftActionsUnresolved({})).toBe(false);
            const guides = createDraftDemoGuideActions(() => room), notes = createDraftDemoTextNoteActions(() => room);
            await expect(guides.reviewDemoGuideDeletion(f.guideId)).rejects.toThrow('Resolve');
            await expect(guides.reviewDemoGuideInsertion({screenId: f.placement.screenId, previousGuideId: f.guideId, nextGuideId: null})).rejects.toThrow('Resolve');
            await expect(notes.createDemoTextNote(f.input, f.placement, 3)).rejects.toThrow('Resolve');
            demoTextNotes.view[phase] = false;
            demoGuides.view[phase] = true;
            await expect(notes.reviewDemoTextNoteInsertion(f.placement)).rejects.toThrow('Resolve');
            expect(requests).toBe(0);
            expect(f.history.undo).toHaveLength(0);
        }
        finally {
            demoTextNotes.destroy();
            demoGuides.destroy();
            f.close();
        }
    });
test('one lost Text note response recovered by exact GET registers original history once', async () => {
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
        expect(path).toBe(`/api/contents/${f.content.id}/demo-text-note-operations/${uuid}?generation=1`);
        return f.receipt(uuid);
    }) as typeof api;
    const demoTextNotes = new DraftDemoTextNoteController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoTextNotes }, actions = createDraftDemoTextNoteActions(() => room);
    const outcome = actions.createDemoTextNote(f.input, f.placement, 3);
    try {
        await until(() => demoTextNotes.view.unknown);
        expect(f.history.undo).toHaveLength(0);
        await actions.checkDemoTextNote();
        expect(await outcome).toBe(f.id);
        expect(f.history.undo).toHaveLength(1);
        await actions.checkDemoTextNote();
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoTextNote')
            throw Error('Expected Text note');
        expect(entry.note.sourceOperationId).toBe(uuid);
        expect(entry.note.action).toBe('create');
    }
    finally {
        demoTextNotes.destroy();
        f.close();
    }
});
test('mutable caller and retired room cannot register a late Text note receipt or merge old bytes', async () => {
    const f = fixture();
    let entered = false, retired = false, release!: () => void;
    const held = new Promise<void>(r => release = r);
    const request = (async (path: string, body?: unknown) => { if (!body)
        return f.current(); entered = true; await held; return f.receipt(path.split('/').at(-1)!); }) as typeof api;
    const demoTextNotes = new DraftDemoTextNoteController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request, () => { }, () => !retired), room = { denied: false, stale: false, undo: f.actor, history: f.history, demoTextNotes }, actions = createDraftDemoTextNoteActions(() => retired ? null : room), before = Y.encodeStateAsUpdate(f.doc), input = structuredClone(f.input), placement = structuredClone(f.placement), outcome = actions.createDemoTextNote(input, placement, 3).catch(e => e);
    input.rect.width = .1;
    input.title = 'Caller change';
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
        demoTextNotes.destroy();
        f.close();
    }
});


test('Note deletion facade registers the exact rich literal source once without replacing XML roots', async () => {
    const f = fixture(); Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(f.copy), {});
    const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, body = map.get('body') as Y.XmlFragment, title = map.get('title') as Y.Text, rect = map.get('rect');
    title.insert(0, '  '); const text = new Y.XmlText(); text.insert(0, '<script>literal</script>', {italic: {}}); legacyParagraph(body).insert(0, [text]);
    Y.applyUpdate(f.copy, Y.encodeStateAsUpdate(f.doc)); removeDemoTextNote(f.copy, f.id, f.placement, {});
    const retained = demoTextNoteRecords(f.doc)[0]!.note; let posts = 0;
    const request = (async (path: string, value?: unknown) => {
        if (!value) return f.current(); posts++;
        expect(value).toMatchObject({action: 'delete', noteId: f.id, note: null});
        return {...await f.receipt(path.split('/').at(-1)!), operation: {operationId: path.split('/').at(-1)!, action: 'delete', noteId: f.id, placement: f.placement, noteDigest: await demoTextNoteDigest(JSON.stringify(retained)), sourceOperationId: null, generation: 1, revision: 4}};
    }) as typeof api;
    const demoTextNotes = new DraftDemoTextNoteController(f.content.id, 1, f.doc, {} as never, () => {}, async () => {}, () => true, async () => {}, request), room = {denied: false, stale: false, undo: f.actor, history: f.history, demoTextNotes}, actions = createDraftDemoTextNoteActions(() => room);
    try {
        const review = await actions.reviewDemoTextNoteDeletion(f.id);
        expect(review.note).toEqual(retained);
        expect(await actions.deleteDemoTextNote(f.id, review.placement, review.revision, review.note)).toBe(f.id);
        expect(posts).toBe(1); expect(f.history.undo).toHaveLength(1);
        const entry = f.history.undo[0]; if (entry?.type !== 'demoTextNote') throw Error('Note history required');
        expect(entry.note.action).toBe('delete'); expect(entry.note.noteDigest).toBe(await demoTextNoteDigest(JSON.stringify(retained)));
        expect(map.get('deleted')).toBe(true); expect(map.get('body')).toBe(body); expect(map.get('title')).toBe(title); expect(map.get('rect')).toBe(rect); expect(demoTextNoteRecords(f.doc)[0]!.note).toEqual(retained);
    } finally {demoTextNotes.destroy(); f.close();}
});
