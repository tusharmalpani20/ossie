import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createDemoChapter, createDemoScreen, createId, decodeDraft, type DemoChapterPlacement, type DemoDraft } from '@ossie/shared';
import { api } from './api';
import { DraftDemoChapterMoveController } from './draft-demo-chapter-move-controller';
const hash = async (v: string) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))).toString('hex');
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const base = draft().chapters[0]!.id, id = createId();
    createDemoChapter(doc, id, { title: 'Original' }, { previousChapterId: base, nextChapterId: null }, {});
    const chapter = structuredClone(draft().chapters[1]!);
    const from: DemoChapterPlacement = { previousChapterId: base, nextChapterId: null }, to: DemoChapterPlacement = { previousChapterId: null, nextChapterId: base };
    const content = { id: createId(), projectId: createId(), kind: 'demo' as const, generation: 1, revision: 3 };
    const current = () => ({ content, draft: draft(), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation: null });
    return { doc, draft, base, id, chapter, from, to, content, current };
}
test('Chapter inverse confirms placement while retaining peer title and child added since original move', async () => {
    const f = fixture();
    const chapters = f.doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
    const title = chapters.get(f.id)!.get('title') as Y.Text;
    f.doc.transact(() => { title.delete(0, title.length); title.insert(0, 'Peer title'); }, {});
    createDemoScreen(f.doc, createId(), { assetId: createId(), title: 'Peer child', altText: 'Image' }, 800, 600, { chapterId: f.id, previousScreenId: null, nextScreenId: null }, {});
    const before = f.draft().chapters[1]!;
    const originalDigest = await hash(JSON.stringify(f.chapter));
    let sent: any;
    const request = (async (path: string, body?: unknown) => {
        if (!body)
            return f.current();
        sent = body;
        return { ...f.current(), content: { ...f.content, revision: 4 }, operation: { operationId: path.split('/').at(-1), action: 'undo', chapterId: f.id, from: f.from, to: f.to, chapterDigest: originalDigest, sourceOperationId: sent.sourceOperationId, generation: 1, revision: 4 } };
    }) as typeof api;
    const c = new DraftDemoChapterMoveController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request);
    try {
        const pending = c.inverse({ operationId: crypto.randomUUID(), action: 'move', chapterId: f.id, from: f.from, to: f.to, chapterDigest: originalDigest, sourceOperationId: crypto.randomUUID(), generation: 1, revision: 2 }, 'undo', crypto.randomUUID());
        void pending.catch(() => { });
        await until(() => !c.view.pending);
        expect(c.view.unknown).toBe(false);
        const operation = await pending;
        expect(operation.action).toBe('undo');
        expect(f.draft().chapters[1]).toEqual(before);
        expect(c.view.unknown).toBe(false);
    }
    finally {
        c.destroy();
        f.doc.destroy();
    }
});
async function until(fn: () => boolean) {
    for (let i = 0; i < 100 && !fn(); i++)
        await new Promise(r => setTimeout(r, 1));
    expect(fn()).toBe(true);
}
function moved(f: ReturnType<typeof fixture>) { const doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(f.doc)); const order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>; doc.transact(() => { order.delete(1, 1); order.insert(0, [f.id]); }, {}); return doc; }
function controller(f: ReturnType<typeof fixture>, request: typeof api, older = () => { }, allowed = () => true) { return new DraftDemoChapterMoveController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, allowed, async () => { }, request, () => { }, allowed, older); }
test('Chapter move freezes caller payload and gaps before async reads; lost receipt uses exactly one GET without resend', async () => {
    const f = fixture(), copy = moved(f);
    let posts = 0, gets = 0, proposal: any, id = '';
    const digest = await hash(JSON.stringify(f.chapter));
    const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${f.content.id}`)
            return f.current();
        if (body) {
            posts++;
            proposal = body;
            id = path.split('/').at(-1)!;
            throw Error('Lost success');
        }
        gets++;
        expect(path).toContain(`/${id}?generation=1`);
        return { ...f.current(), content: { ...f.content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: id, action: 'move', chapterId: f.id, from: proposal.from, to: proposal.to, chapterDigest: digest, sourceOperationId: null, generation: 1, revision: 4 } };
    }) as typeof api;
    const c = controller(f, request);
    const chapter = structuredClone(f.chapter), from = { ...f.from }, to = { ...f.to };
    const outcome = c.move(chapter, from, to, 3);
    chapter.title = 'Hostile';
    from.previousChapterId = null;
    to.nextChapterId = null;
    try {
        await until(() => c.view.unknown);
        expect(proposal.from).toEqual(f.from);
        expect(proposal.to).toEqual(f.to);
        expect(proposal.chapterDigest).toBe(digest);
        expect(proposal.expectedRevision).toBe(3);
        await c.check();
        expect((await outcome).chapterId).toBe(f.id);
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        expect(f.draft().chapters[0]!.id).toBe(f.id);
    }
    finally {
        c.destroy();
        copy.destroy();
        f.doc.destroy();
    }
});
test('Original same-revision Chapter receipts reject wrong full payload, gap and extra receipt fields', async () => {
    for (const kind of ['payload', 'gap', 'shape'] as const) {
        const f = fixture(), copy = moved(f);
        const digest = await hash(JSON.stringify(f.chapter));
        if (kind === 'payload') {
            const title = ((copy.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(f.id)!.get('title')) as Y.Text;
            copy.transact(() => title.insert(0, 'Unexpected '), {});
        }
        if (kind === 'gap') {
            const order = copy.getMap('draft').get('chapterOrder') as Y.Array<string>;
            copy.transact(() => { order.delete(0, 1); order.insert(1, [f.id]); }, {});
        }
        const request = (async (path: string, body?: unknown) => {
            if (!body)
                return f.current();
            return { ...f.current(), content: { ...f.content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: path.split('/').at(-1), action: 'move', chapterId: f.id, from: f.from, to: f.to, chapterDigest: digest, sourceOperationId: null, generation: 1, revision: 4, ...(kind === 'shape' ? { extra: true } : {}) } };
        }) as typeof api;
        const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc);
        const outcome = c.move(f.chapter, f.from, f.to, 3).catch(e => e);
        try {
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        }
        finally {
            c.destroy();
            await outcome;
            copy.destroy();
            f.doc.destroy();
        }
    }
});
test('Newer-generation receipt fences synchronously and never resolves into old history even authority is pending', async () => {
    const f = fixture();
    let stale = false, release!: () => void;
    const authority = new Promise<void>(r => release = r);
    const digest = await hash(JSON.stringify(f.chapter));
    const request = (async (path: string, body?: unknown) => {
        if (!body)
            return f.current();
        return { ...f.current(), content: { ...f.content, generation: 2, revision: 1 }, operation: { operationId: path.split('/').at(-1), action: 'move', chapterId: f.id, from: f.from, to: f.to, chapterDigest: digest, sourceOperationId: null, generation: 1, revision: 4 } };
    }) as typeof api;
    const c = new DraftDemoChapterMoveController(f.content.id, 1, f.doc, {} as never, () => { }, () => authority, () => true, async () => { }, request, () => { }, () => !stale, () => { stale = true; });
    const before = Y.encodeStateAsUpdate(f.doc), outcome = c.move(f.chapter, f.from, f.to, 3).catch(e => e);
    try {
        await until(() => stale);
        expect(c.view.pending).toBe(true);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        release();
        expect(await outcome).toBeInstanceOf(Error);
        expect(c.view.pending).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    finally {
        release();
        c.destroy();
        f.doc.destroy();
    }
});
test('Authoritative absence preserves explicit review and never silently resends', async () => {
    const f = fixture();
    let posts = 0, gets = 0;
    const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${f.content.id}`)
            return f.current();
        if (body) {
            posts++;
            throw Error('Lost');
        }
        gets++;
        return f.current();
    }) as typeof api;
    const c = controller(f, request), outcome = c.move(f.chapter, f.from, f.to, 3).catch(e => e);
    try {
        await until(() => c.view.unknown);
        await c.check();
        expect(await outcome).toBeInstanceOf(Error);
        expect(c.view.conflict).toBe(true);
        expect(posts).toBe(1);
        expect(gets).toBe(1);
    }
    finally {
        c.destroy();
        f.doc.destroy();
    }
});
test('Review supports an initial no-op but actual move rejects it; disposing a read never returns a stale review', async () => {
    const f = fixture();
    let release!: () => void;
    const read = new Promise<void>(r => release = r);
    let hold = false, posts = 0;
    const request = (async (_path: string, body?: unknown) => {
        if (body)
            posts++;
        if (hold)
            await read;
        return f.current();
    }) as typeof api;
    const c = controller(f, request);
    try {
        const result = await c.review(f.id, f.from);
        expect(result.chapter).toEqual(f.chapter);
        result.chapter.title = 'Caller';
        expect(f.draft().chapters[1]!.title).toBe('Original');
        await expect(c.move(f.chapter, f.from, f.from, 3)).rejects.toThrow();
        expect(posts).toBe(0);
        hold = true;
        const pending = c.review(f.id, f.to);
        c.destroy();
        release();
        await expect(pending).rejects.toThrow('closed');
    }
    finally {
        release();
        c.destroy();
        f.doc.destroy();
    }
});
test('Newer-state recovery still rejects corrupt immutable Chapter digest and source orientation', async () => {
    for (const kind of ['digest', 'source', 'orientation', 'revision'] as const) {
        const f = fixture();
        let posts = 0, gets = 0, id = '';
        const expected = await hash(JSON.stringify(f.chapter));
        const request = (async (path: string, body?: unknown) => {
            if (path === `/api/contents/${f.content.id}`)
                return f.current();
            if (body) {
                posts++;
                id = path.split('/').at(-1)!;
                throw Error('Lost');
            }
            gets++;
            return { ...f.current(), content: { ...f.content, revision: kind === 'revision' ? 3 : 9 }, operation: { operationId: id, action: 'move', chapterId: f.id, from: kind === 'orientation' ? f.to : f.from, to: f.to, chapterDigest: kind === 'digest' ? '0'.repeat(64) : expected, sourceOperationId: kind === 'source' ? crypto.randomUUID() : null, generation: 1, revision: 4 } };
        }) as typeof api;
        const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), outcome = c.move(f.chapter, f.from, f.to, 3).catch(e => e);
        try {
            await until(() => c.view.unknown);
            await c.check();
            expect(c.view.unknown).toBe(true);
            expect(posts).toBe(1);
            expect(gets).toBe(1);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        }
        finally {
            c.destroy();
            await outcome;
            f.doc.destroy();
        }
    }
});
test('Same-revision inverse rejects an incorrect current Chapter position without comparing peer payload to the original', async () => {
    const f = fixture(), copy = moved(f), originalDigest = await hash(JSON.stringify(f.chapter));
    const source = crypto.randomUUID();
    const request = (async (path: string, body?: unknown) => {
        if (!body)
            return f.current();
        return { ...f.current(), content: { ...f.content, revision: 4 }, stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation: { operationId: path.split('/').at(-1), action: 'undo', chapterId: f.id, from: f.from, to: f.to, chapterDigest: originalDigest, sourceOperationId: source, generation: 1, revision: 4 } };
    }) as typeof api;
    const c = controller(f, request), before = Y.encodeStateAsUpdate(f.doc), outcome = c.inverse({ operationId: source, action: 'move', chapterId: f.id, from: f.from, to: f.to, chapterDigest: originalDigest, sourceOperationId: source, generation: 1, revision: 2 }, 'undo', source).catch(e => e);
    try {
        await until(() => c.view.unknown);
        expect(c.view.error).toContain('position');
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    finally {
        c.destroy();
        await outcome;
        copy.destroy();
        f.doc.destroy();
    }
});
import { ActorDraftUndo } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
import { createDraftDemoChapterMoveActions } from './draft-demo-chapter-move-actions';
import { generationOperationView } from './draft-generation-operation-view';
for (const phase of ['pending', 'unknown'] as const)
    test(`Chapter move ${phase} survives generation retirement with one exact GET and no old history/bytes`, async () => {
        const f = fixture(), before = Y.encodeStateAsUpdate(f.doc), actor = new ActorDraftUndo(f.doc), history = new DraftSessionHistory(actor, () => { });
        let posts = 0, gets = 0, id = '', release = () => { }, stale = false;
        const expected = await hash(JSON.stringify(f.chapter));
        const request = (async (path: string, body?: unknown) => { if (path === `/api/contents/${f.content.id}`)
            return f.current(); if (body) {
            posts++;
            id = path.split('/').at(-1)!;
            await new Promise<void>(r => release = r);
            throw Error('Lost');
        } gets++; expect(path).toBe(`/api/contents/${f.content.id}/demo-chapter-move-operations/${id}?generation=1`); return { ...f.current(), content: { ...f.content, generation: 2, revision: 1 }, operation: { operationId: id, action: 'move', chapterId: f.id, from: f.from, to: f.to, chapterDigest: expected, sourceOperationId: null, generation: 1, revision: 4 } }; }) as typeof api;
        const c = new DraftDemoChapterMoveController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { throw Error('Authority unavailable'); }, () => true, async () => { }, request, () => { }, () => !stale, () => { stale = true; });
        const room = { denied: false, stale: false, undo: actor, history, demoChapterMoves: c }, facade = createDraftDemoChapterMoveActions(() => room);
        const outcome = facade.moveDemoChapter(f.chapter, f.from, f.to, 3).catch(e => e);
        try {
            await until(() => posts === 1);
            if (phase === 'unknown') {
                release();
                await until(() => c.view.unknown);
            }
            const copied = generationOperationView(c, { pending: false, unknown: false, conflict: false, error: '' }, true);
            expect(copied[phase]).toBe(true);
            copied.error = 'Caller';
            expect(c.view.error).not.toBe('Caller');
            room.stale = true;
            if (phase === 'pending') {
                release();
                await until(() => c.view.unknown);
            }
            await facade.checkDemoChapterMove();
            expect((await outcome).message).toContain('earlier Draft');
            expect(stale).toBe(true);
            expect(posts).toBe(1);
            expect(gets).toBe(1);
            expect(history.undo).toHaveLength(0);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        }
        finally {
            release();
            c.destroy();
            await outcome;
            history.destroy();
            actor.destroy();
            f.doc.destroy();
        }
    });
