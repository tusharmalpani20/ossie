import { legacyParagraph } from './test-legacy-body';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, createDemoScreen, createDemoTextNote, removeDemoTextNote, restoreDemoTextNote, editDraftTextNoteSave, getDraftTextNoteSave, type DemoTextNoteSaveOperation, type DemoTextNoteOperation, decodeDraft } from '@ossie/shared';
import {api} from './api';
import {DraftDemoTextNoteSaveController} from './draft-demo-text-note-save-controller';
import { DraftSessionHistory } from './draft-session-history';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const root = doc.getMap('draft'), chapterId = [...(root.get('chapters') as Y.Map<unknown>).keys()][0]!, screenId = createId(), id = createId(), placement = { screenId, previousOverlayId: null, nextOverlayId: null };
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId, previousScreenId: null, nextScreenId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    createDemoTextNote(doc, id, { title: 'Text note', rect: { x: .2, y: .3, width: .4, height: .1 } }, placement, {});
    const before = getDraftTextNoteSave(doc, id), after = {rect: {...before.rect, x: .3}};
    const receipt = (revision = 3): DemoTextNoteSaveOperation => ({ operationId: crypto.randomUUID(), action: 'change', noteId: id, before: structuredClone(before), after: structuredClone(after), sourceOperationId: null, generation: 1, revision });
    return { doc, id, placement, actor, history, before, after, receipt, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
test('Save history composes lifecycle and native chronology while preserving peer prose and original bundles', async () => {
    const f = fixture();
    try {
        const creation: DemoTextNoteOperation = { operationId: crypto.randomUUID(), action: 'create', noteId: f.id, placement: f.placement, noteDigest: 'a'.repeat(64), generation: 1, revision: 2, sourceOperationId: null };
        f.history.confirmDemoTextNote(creation);
        const source = f.receipt();
        editDraftTextNoteSave(f.doc, f.id, source.after, {});
        f.history.confirmDemoTextNoteSave(source);
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own Summary');
        f.actor.stopCapturing();
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, rect = map.get('rect'), body = map.get('body');
        (f.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer ');
        let latest = source.operationId, lifeLatest = creation.operationId, revision = 3;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document action'); }];
            args[26] = async (entry, d, guard) => { expect(guard).toBe(lifeLatest); expect(entry.sourceOperationId).toBe(creation.operationId); if (d === 'undo')
                removeDemoTextNote(f.doc, f.id, f.placement, {});
            else
                restoreDemoTextNote(f.doc, f.id, f.placement, {}); lifeLatest = crypto.randomUUID(); return { ...entry, operationId: lifeLatest, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[27] = async (entry, d, guard) => { expect(guard).toBe(latest); expect(entry.sourceOperationId).toBe(source.operationId); expect(entry.before).toEqual(f.before); expect(entry.after).toEqual(f.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftTextNoteSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, operationId: latest, action: d, before, after, revision: ++revision }; };
            return f.history.run(...args);
        };
        for (let i = 0; i < 3; i++)
            await run('undo');
        expect(map.get('deleted')).toBe(true);
        for (let i = 0; i < 3; i++)
            await run('redo');
        expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(f.after);
        expect((map.get('title') as Y.Text).toString()).toBe('Text note');
        expect((f.doc.getMap('draft').get('summary') as Y.Text).toString()).toBe('Peer Own Summary');
        expect(map.get('rect')).toBe(rect);
        expect(map.get('body')).toBe(body);
    }
    finally {
        f.close();
    }
});
test('Save sources copy bundles, deduplicate, bound actor100 and retain conflicts until explicit Skip', async () => {
    const f = fixture();
    try {
        const source = f.receipt(), original = structuredClone(source);
        f.history.confirmDemoTextNoteSave(source);
        f.history.confirmDemoTextNoteSave(source);
        source.before.rect.x = .5;
        expect(f.history.undo).toHaveLength(1);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoTextNoteSave')
            throw Error('Expected Save');
        expect(entry.save.before).toEqual(original.before);
        for (let revision = 4; revision < 108; revision++)
            f.history.confirmDemoTextNoteSave(f.receipt(revision));
        expect(f.history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[27] = async () => { throw Error('Foreign Save barrier'); };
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
test('two Saves on one Text note follow the latest inverse UUID across repeated Undo/Redo', async () => {
    const f = fixture();
    try {
        const first = f.receipt(), second = { ...f.receipt(4), before: structuredClone(first.after), after: { ...structuredClone(first.after), rect: { ...first.after.rect, x: .1 } } };
        editDraftTextNoteSave(f.doc, f.id, first.after, {});
        f.history.confirmDemoTextNoteSave(first);
        editDraftTextNoteSave(f.doc, f.id, second.after, {});
        f.history.confirmDemoTextNoteSave(second);
        let latest = second.operationId, revision = 4;
        for (const direction of ['undo', 'undo', 'redo', 'redo', 'undo', 'redo'] as const) {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected'); }];
            args[27] = async (entry, d, guard) => { expect(guard).toBe(latest); const source = entry.sourceOperationId === first.operationId ? first : second; expect(entry.before).toEqual(source.before); expect(entry.after).toEqual(source.after); const before = d === 'undo' ? entry.after : entry.before, after = d === 'undo' ? entry.before : entry.after; editDraftTextNoteSave(f.doc, f.id, after, {}); latest = crypto.randomUUID(); return { ...entry, action: d, operationId: latest, before, after, revision: ++revision }; };
            await f.history.run(...args);
        }
        expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(second.after);
    }
    finally {
        f.close();
    }
});

test('native, lifecycle and Save share one actor100 bound, with independent receipt families', () => {
    const f = fixture();
    try {
        const life = (revision: number): DemoTextNoteOperation => ({
            operationId: crypto.randomUUID(), action: 'create', noteId: createId(),
            placement: f.placement, noteDigest: 'c'.repeat(64),
            sourceOperationId: null, generation: 1, revision,
        });
        const original = life(3), save = f.receipt(3);
        f.history.confirmDemoTextNote(original);
        f.history.confirmDemoTextNoteSave(save);
        f.history.confirmDemoTextNote(original);
        f.history.confirmDemoTextNoteSave(save);
        expect(f.history.undo.map(entry => entry.type)).toEqual(['demoTextNote', 'demoTextNoteSave']);
        for (let revision = 4; revision <= 43; revision++) {
            f.actor.edit({type: 'draft', field: 'summary'}, `Own ${revision}`);
            f.actor.stopCapturing();
            f.history.confirmDemoTextNote(life(revision));
            f.history.confirmDemoTextNoteSave(f.receipt(revision));
        }
        expect(f.history.undo).toHaveLength(100);
        expect(f.history.undo.filter(entry => entry.type === 'native')).toHaveLength(33);
        expect(f.history.undo.filter(entry => entry.type === 'demoTextNote')).toHaveLength(33);
        expect(f.history.undo.filter(entry => entry.type === 'demoTextNoteSave')).toHaveLength(34);
        expect(f.actor.manager.undoStack).toHaveLength(33);
    } finally { f.close(); }
});

test.each(['native', 'lifecycle', 'save'] as const)('new %s action clears Text note Save redo without resurrecting an old receipt', async kind => {
    const f = fixture();
    try {
        const source = f.receipt();
        editDraftTextNoteSave(f.doc, f.id, source.after, {});
        f.history.confirmDemoTextNoteSave(source);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected Document action'); }];
        args[27] = async entry => {
            editDraftTextNoteSave(f.doc, f.id, entry.before, {});
            return {...entry, operationId: crypto.randomUUID(), action: 'undo', before: entry.after, after: entry.before, revision: 4};
        };
        await f.history.run(...args);
        expect(f.history.redo).toHaveLength(1);
        if (kind === 'native') f.actor.edit({type: 'draft', field: 'summary'}, 'New edit');
        if (kind === 'lifecycle') f.history.confirmDemoTextNote({
            operationId: crypto.randomUUID(), action: 'delete', noteId: f.id,
            placement: f.placement, noteDigest: 'd'.repeat(64),
            generation: 1, revision: 5, sourceOperationId: null,
        });
        if (kind === 'save') f.history.confirmDemoTextNoteSave(f.receipt(5));
        expect(f.history.redo).toHaveLength(0);
        const count = f.history.undo.length;
        f.history.confirmDemoTextNoteSave(source);
        expect(f.history.undo).toHaveLength(count);
        expect(() => f.history.confirmDemoTextNoteSave({...f.receipt(6),action:'undo',sourceOperationId:source.operationId})).toThrow('original');
    } finally { f.close(); }
});

test('Note position history and native XML Undo preserve independent peer prose, marks and original containers', async () => {
    const f = fixture();
    try {
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, title = map.get('title') as Y.Text, body = map.get('body') as Y.XmlFragment, paragraph = legacyParagraph(body), text = new Y.XmlText(), rect = map.get('rect');
        text.insert(0, 'Original'); paragraph.insert(0, [text]);
        const source = f.receipt(); editDraftTextNoteSave(f.doc, f.id, source.after, {}); f.history.confirmDemoTextNoteSave(source);
        f.doc.transact(() => text.insert(text.length, ' own'), f.actor.origin); f.actor.stopCapturing();
        const peer = new Y.Doc();
        try {
            Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
            const peerMap = (peer.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!;
            (peerMap.get('title') as Y.Text).insert(0, 'Peer ');
            const peerText = ((peerMap.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
            peerText.format(0, 8, {bold: {}}); peerText.insert(peerText.length, ' peer', {italic: {}});
            Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
        } finally {peer.destroy();}
        let latest = source.operationId, revision = 3;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => {throw Error('Unexpected Document action');}];
            args[27] = async (entry, action, guard) => {
                expect(guard).toBe(latest); expect(entry.sourceOperationId).toBe(source.operationId); expect(entry.before).toEqual(f.before); expect(entry.after).toEqual(f.after);
                const before = action === 'undo' ? entry.after : entry.before, after = action === 'undo' ? entry.before : entry.after;
                editDraftTextNoteSave(f.doc, f.id, after, {}); latest = crypto.randomUUID();
                return {...entry, action, before, after, operationId: latest, revision: ++revision};
            };
            return f.history.run(...args);
        };
        await run('undo'); await run('undo');
        expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(f.before);
        expect(title.toString()).toBe('Peer Text note');
        expect(text.toDelta()).toEqual([{insert: 'Original', attributes: {bold: {}}}, {insert: ' peer', attributes: {italic: {}}}]);
        await run('redo'); await run('redo');
        expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(f.after);
        expect(text.toDelta()).toEqual([{insert: 'Original', attributes: {bold: {}}}, {insert: ' own'}, {insert: ' peer', attributes: {italic: {}}}]);
        expect(map.get('title')).toBe(title); expect(map.get('body')).toBe(body); expect(body.get(0)).toBe(paragraph); expect(paragraph.get(0)).toBe(text); expect(map.get('rect')).toBe(rect);
    } finally {f.close();}
});


test('an unknown real Note position controller inverse holds history until one exact GET confirms it', async () => {
    const f = fixture(), server = new Y.Doc();
    f.actor.edit({type: 'draft', field: 'summary'}, 'Earlier own action'); f.actor.stopCapturing();
    const source = f.receipt(); editDraftTextNoteSave(f.doc, f.id, source.after, {}); f.history.confirmDemoTextNoteSave(source);
    Y.applyUpdate(server, Y.encodeStateAsUpdate(f.doc)); editDraftTextNoteSave(server, f.id, source.before, {});
    const content = {id: createId(), projectId: createId(), kind: 'demo' as const, title: 'Demo', generation: 1, revision: 3};
    const status = (doc: Y.Doc, revision: number) => {
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo') throw Error('Demo required');
        return {content: {...content, revision}, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')};
    };
    let posts = 0, gets = 0, uuid = '';
    const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${content.id}`) return {...status(f.doc, 3), operation: null};
        if (body) {
            posts++; uuid = path.split('/').at(-1)!;
            expect(body).toEqual({generation: 1, action: 'undo', noteId: f.id, before: f.after, after: f.before, expectedRevision: null, sourceOperationId: source.operationId, expectedOperationId: source.operationId});
            throw Error('Acknowledgement lost');
        }
        gets++; expect(path).toBe(`/api/contents/${content.id}/demo-text-note-save-operations/${uuid}?generation=1`);
        return {...status(server, 4), operation: {...source, operationId: uuid, action: 'undo', before: source.after, after: source.before, sourceOperationId: source.operationId, revision: 4}};
    }) as typeof api;
    const controller = new DraftDemoTextNoteSaveController(content.id, 1, f.doc, {} as never, () => {}, async () => {}, () => true, async () => {}, request);
    const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => {throw Error('Unexpected Document action');}];
    args[27] = (entry, direction, guard) => controller.inverse(entry, direction, guard);
    const outcome = f.history.run(...args);
    try {
        for (let wait = 0; wait < 100 && !controller.view.unknown; wait++) await new Promise(resolve => setTimeout(resolve, 1));
        expect(controller.view.unknown).toBe(true); expect(f.history.busy).toBe(true); expect(f.history.undo).toHaveLength(2);
        await f.history.run('undo', args[1]); f.history.skip('undo'); expect(f.history.undo).toHaveLength(2);
        await controller.check(); await outcome; await controller.check();
        expect(posts).toBe(1); expect(gets).toBe(1); expect(f.history.busy).toBe(false); expect(f.history.undo).toHaveLength(1); expect(f.history.redo).toHaveLength(1);
        expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(f.before);
        const entry = f.history.redo[0]; if (entry?.type !== 'demoTextNoteSave') throw Error('Note position history required');
        expect(entry.save.sourceOperationId).toBe(source.operationId); expect(entry.save.operationId).toBe(uuid); expect(entry.save.before).toEqual(f.before); expect(entry.save.after).toEqual(f.after);
    } finally {controller.destroy(); await outcome.catch(() => {}); server.destroy(); f.close();}
});
