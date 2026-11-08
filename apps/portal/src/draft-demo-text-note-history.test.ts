import { legacyParagraph } from './test-legacy-body';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, createDemoScreen, createDemoTextNote, removeDemoTextNote, restoreDemoTextNote, decodeDraft, type DemoTextNoteOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
        throw Error('Expected Demo'); return d; };
    const screenId = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId: draft().chapters[0]!.id, previousScreenId: null, nextScreenId: null }, {});
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), id = createId(), placement = { screenId, previousOverlayId: null, nextOverlayId: null };
    const operation = (revision: number, action: 'create' | 'delete' = 'create'): DemoTextNoteOperation => ({ operationId: crypto.randomUUID(), action, noteId: id, placement, noteDigest: 'a'.repeat(64), generation: 1, revision, sourceOperationId: null });
    const close = () => { history.destroy(); actor.destroy(); doc.destroy(); };
    return { doc, draft, actor, history, id, placement, operation, close };
}
test.each(['create', 'delete'] as const)('Text note %s and native Summary share actor chronology, immutable source orientation and latest-own guards', async (action) => {
    const f = fixture();
    try {
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own first');
        f.actor.stopCapturing();
        createDemoTextNote(f.doc, f.id, { title: 'Text note', rect: { x: .2, y: .3, width: .4, height: .1 } }, f.placement, {});
        if (action === 'delete')
            removeDemoTextNote(f.doc, f.id, f.placement, {});
        const op = f.operation(2, action), source = op.operationId;
        f.history.confirmDemoTextNote(op);
        f.history.confirmDemoTextNote(op);
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, containers = [map, map.get('title'), map.get('body'), map.get('rect')];
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own last');
        f.actor.stopCapturing();
        let latest = source, revision = 2;
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
            args[26] = async (entry, d, guard) => {
                expect(entry.action).toBe(action);
                expect(entry.sourceOperationId).toBe(source);
                expect(entry.noteDigest).toBe(op.noteDigest);
                expect(guard).toBe(latest);
                const restore = (d === 'undo') === (action === 'delete');
                if (restore)
                    restoreDemoTextNote(f.doc, f.id, entry.placement, {});
                else
                    removeDemoTextNote(f.doc, f.id, entry.placement, {});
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
        [map, map.get('title'), map.get('body'), map.get('rect')].forEach((value, i) => expect(value).toBe(containers[i]));
    }
    finally {
        f.close();
    }
});
test('Text note originals copy caller data, reject inverse registration, bound actor100 and preserve failed inverse until Skip', async () => {
    const f = fixture();
    try {
        const r = f.operation(2), copy = structuredClone(r);
        f.history.confirmDemoTextNote(r);
        r.placement.screenId = createId();
        r.noteDigest = 'b'.repeat(64);
        const entry = f.history.undo[0];
        if (entry?.type !== 'demoTextNote')
            throw Error('Expected Text note');
        expect(entry.note.placement).toEqual(copy.placement);
        expect(entry.note.noteDigest).toBe(copy.noteDigest);
        expect(() => f.history.confirmDemoTextNote({ ...f.operation(3), action: 'remove', sourceOperationId: copy.operationId })).toThrow('original');
        for (let revision = 3; revision < 105; revision++)
            f.history.confirmDemoTextNote({ ...f.operation(revision), noteId: createId() });
        expect(f.history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[26] = async () => { throw Error('Peer Text note changed'); };
        await expect(f.history.run(...args)).rejects.toThrow('Peer Text note changed');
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
        createDemoTextNote(f.doc, f.id, {title: 'Text note', rect: {x: .2, y: .3, width: .4, height: .1}}, f.placement, {});
        const created = f.operation(2), deleted = f.operation(3, 'delete');
        f.history.confirmDemoTextNote(created); removeDemoTextNote(f.doc, f.id, f.placement, {}); f.history.confirmDemoTextNote(deleted);
        let latest = deleted.operationId;
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => {throw Error('Unexpected Document move');}];
        args[26] = async (entry, _direction, guard) => {
            expect(guard).toBe(latest);
            expect(entry.sourceOperationId).toBe(entry.action === 'delete' ? deleted.operationId : created.operationId);
            if (entry.action === 'delete') restoreDemoTextNote(f.doc, f.id, entry.placement, {});
            else removeDemoTextNote(f.doc, f.id, entry.placement, {});
            latest = crypto.randomUUID();
            return {...entry, operationId: latest, action: entry.action === 'delete' ? 'restore' : 'remove', revision: 4};
        };
        await f.history.run(...args); await f.history.run(...args);
        expect(f.history.undo).toHaveLength(0); expect(f.history.redo).toHaveLength(2);
    } finally {f.close();}
});


test('Note native prose Undo preserves peer formatting and original XML containers around retained lifecycle', async () => {
    const f = fixture();
    try {
        createDemoTextNote(f.doc, f.id, {title: 'Caption', rect: {x: .2, y: .3, width: .4, height: .1}}, f.placement, {});
        const map = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, body = map.get('body') as Y.XmlFragment, paragraph = legacyParagraph(body), text = new Y.XmlText();
        text.insert(0, 'Original'); paragraph.insert(0, [text]);
        const title = map.get('title'), rect = map.get('rect');
        f.doc.transact(() => text.insert(text.length, ' own'), f.actor.origin); f.actor.stopCapturing();
        const peer = new Y.Doc(); Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
        const peerBody = (peer.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.get('body') as Y.XmlFragment;
        ((peerBody.get(0) as Y.XmlElement).get(0) as Y.XmlText).format(0, 8, {bold: {}});
        Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {}); peer.destroy();
        const original = f.operation(2, 'delete'); removeDemoTextNote(f.doc, f.id, f.placement, {}); f.history.confirmDemoTextNote(original);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => {throw Error('Unexpected Document move');}];
        args[26] = async (entry, direction, latest) => {
            expect(latest).toBe(original.operationId); expect(direction).toBe('undo');
            restoreDemoTextNote(f.doc, f.id, entry.placement, {});
            return {...entry, action: 'restore', operationId: crypto.randomUUID(), revision: 3};
        };
        await f.history.run(...args); expect(map.get('deleted')).toBe(false);
        await f.history.run(...args);
        expect(text.toDelta().map((part: {insert?: unknown}) => part.insert).join('')).toBe('Original');
        expect(f.draft().chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)).toMatchObject({body: {content: [{content: [{text: 'Original', marks: [{type: 'bold'}]}]}]}});
        expect(map.get('body')).toBe(body); expect(body.get(0)).toBe(paragraph); expect(paragraph.get(0)).toBe(text); expect(map.get('title')).toBe(title); expect(map.get('rect')).toBe(rect);
        await f.history.run('redo', args[1]); expect(text.toDelta().map((part: {insert?: unknown}) => part.insert).join('')).toBe('Original own');
    } finally {f.close();}
});

test('an unresolved Note inverse holds the actor chronology until its exact outcome settles', async () => {
    const f = fixture();
    let release!: () => void;
    try {
        f.actor.edit({type: 'draft', field: 'summary'}, 'Earlier'); f.actor.stopCapturing();
        const original = f.operation(2); f.history.confirmDemoTextNote(original);
        const held = new Promise<void>(resolve => release = resolve);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => {throw Error('Unexpected');}];
        args[26] = async entry => {await held; return {...entry, action: 'remove', operationId: crypto.randomUUID(), revision: 3};};
        const pending = f.history.run(...args);
        expect(f.history.busy).toBe(true); expect(f.history.undo).toHaveLength(2);
        await f.history.run('undo', args[1]); f.history.skip('undo');
        expect(f.history.undo).toHaveLength(2); expect(f.draft().summary).toBe('Earlier');
        release(); await pending; expect(f.history.undo).toHaveLength(1); expect(f.history.redo).toHaveLength(1);
    } finally {release?.(); f.close();}
});


test('Note semantic originals and native edits share one hundred retained entries and trimmed originals cannot register again', () => {
    const f = fixture();
    try {
        const first = f.operation(2); f.history.confirmDemoTextNote(first);
        for (let index = 0; index < 60; index++) {
            f.actor.edit({type: 'draft', field: 'summary'}, `Own ${index}`); f.actor.stopCapturing();
            f.history.confirmDemoTextNote({...f.operation(index + 3), noteId: createId()});
        }
        expect(f.history.undo).toHaveLength(100);
        expect(f.history.undo.filter(entry => entry.type === 'native')).toHaveLength(50);
        expect(f.history.undo.filter(entry => entry.type === 'demoTextNote')).toHaveLength(50);
        f.history.confirmDemoTextNote(first); expect(f.history.undo).toHaveLength(100);
        expect(f.history.undo.some(entry => entry.type === 'demoTextNote' && entry.note.sourceOperationId === first.operationId)).toBe(false);
    } finally {f.close();}
});
