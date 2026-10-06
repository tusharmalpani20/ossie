import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoHighlight, createDemoScreen, editDraftHighlightSave, getDraftHighlightSave, decodeDraft, removeDemoHighlight, type DemoHighlightSave, type DemoHighlightSaveProposal } from '@ossie/shared';
import { api } from './api';
import { DraftDemoHighlightSaveController } from './draft-demo-highlight-save-controller';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Existing Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const draft = (target = doc) => {
        const d = decodeDraft(Y.encodeStateAsUpdate(target));
        if (d.kind !== 'demo')
            throw Error('Expected Demo');
        return d;
    }, screen = draft().chapters[0]!.screens[0]!, id = createId(), placement = { screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null };
    createDemoHighlight(doc, id, { title: '  Highlight target  ', tooltip: '  Plain <b>tooltip</b>  ', rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'outline', intensity: 'medium', color: 'primary' }, placement, {});
    const content = { id: createId(), projectId: createId(), kind: 'demo' as const, title: 'Demo', revision: 3, generation: 1 }, before = getDraftHighlightSave(doc, id), after: DemoHighlightSave = { title: '  Updated target  ', tooltip: ' Updated literal tooltip ', rect: { x: .4, y: .2, width: .3, height: .1 }, style: 'scrim', intensity: 'high', color: 'highlight' };
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    editDraftHighlightSave(copy, id, after, {});
    const current = () => ({ content, draft: draft() });
    const saved = (uuid: string, target = copy, revision = 4) => ({ content: { ...content, revision }, draft: draft(target), stateBase64: Buffer.from(Y.encodeStateAsUpdate(target)).toString('base64'), operation: { operationId: uuid, action: 'change' as const, highlightId: id, before, after, sourceOperationId: null, generation: 1, revision: 4 } });
    const close = () => { copy.destroy(); doc.destroy(); };
    return { doc, draft, screen, id, placement, content, before, after, copy, current, saved, close };
}
const make = (f: ReturnType<typeof fixture>, request: typeof api, flush = async () => { }, live = () => true, older = () => { }) => new DraftDemoHighlightSaveController(f.content.id, 1, f.doc, {} as never, () => { }, async () => { }, () => true, flush, request, () => { }, live, older);
async function until(fn: () => boolean) {
    for (let i = 0; i < 100 && !fn(); i++)
        await new Promise(r => setTimeout(r, 1));
    expect(fn()).toBe(true);
}
test('same-generation later state must retain the saved Highlight and its original native Screen owner', async () => {
    for (const missing of [true, false]) {
        const f = fixture();
        if (!missing) {
            removeDemoHighlight(f.copy, f.id, f.placement, {});
            const other = createId();
            createDemoScreen(f.copy, other, { assetId: createId(), title: 'Other', altText: 'Other' }, 800, 600, { chapterId: f.draft().chapters[0]!.id, previousScreenId: f.screen.id, nextScreenId: null }, {});
            (f.copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.set('screenId', other);
        }
        // Missing target uses the valid original captured state, with only the Highlight removed
        // from its native map/order. No malformed bytes are needed for this regression.
        const target = new Y.Doc();
        Y.applyUpdate(target, Y.encodeStateAsUpdate(f.doc));
        if (missing) {
            const root = target.getMap('draft');
            (root.get('overlays') as Y.Map<unknown>).delete(f.id);
            const order = ((root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!.get('overlayOrder')) as Y.Array<string>;
            order.delete(1, 1);
        }
        const validRequest = (async (path: string, body?: unknown) => body ? f.saved(path.split('/').at(-1)!, missing ? target : f.copy, 6) : f.current()) as typeof api;
        const c = make(f, validRequest), bytes = Y.encodeStateAsUpdate(f.doc), outcome = c.change(f.id, f.before, f.after, 3).catch(e => e);
        try {
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        finally {
            c.destroy();
            await outcome;
            target.destroy();
            f.close();
        }
    }
});
function label(target: Y.Doc, id: string, value: string) { const text = ((target.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!.get('title')) as Y.Text; text.delete(0, text.length); text.insert(0, value); }
test('lost acknowledgement checks the exact UUID without resending and freezes caller settings while preserving a later saved label', async () => {
    const f = fixture(), before = structuredClone(f.before), after = structuredClone(f.after), calls: {
        path: string;
        body?: unknown;
    }[] = [];
    label(f.copy, f.id, 'Peer label');
    let release!: () => void;
    const gate = new Promise<void>(r => release = r);
    const request = (async (path: string, body?: unknown) => {
        calls.push({ path, body: structuredClone(body) });
        if (body)
            throw Error('Lost acknowledgement');
        if (path.includes('demo-highlight-save-operations'))
            return f.saved(path.split('/').at(-1)!.split('?')[0]!, f.copy, 6);
        return f.current();
    }) as typeof api;
    const c = make(f, request, () => gate), pending = c.change(f.id, before, after, 3);
    before.rect.x = .9;
    after.rect.x = .01;
    after.style = 'outline';
    release();
    try {
        await until(() => c.view.unknown);
        await c.check();
        const receipt = await pending;
        expect(calls.filter(c => c.body)).toHaveLength(1);
        expect(calls[2]!.path).toBe(`${calls[1]!.path}?generation=1`);
        expect((calls[1]!.body as DemoHighlightSaveProposal).after).toEqual(f.after);
        expect(receipt.after).toEqual(f.after);
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual({...f.after,title:'Peer label'});
        expect(f.draft().chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)!.title).toBe('Peer label');
    }
    finally {
        c.destroy();
        f.close();
    }
});
test('strict receipts and encoded canonical state reject forged results without merging', async () => {
    const corruptions: ((v: ReturnType<ReturnType<typeof fixture>["saved"]>) => void)[] = [
        v => v.operation.operationId = crypto.randomUUID(),
        v => { Reflect.set(v.operation, "sourceOperationId", crypto.randomUUID()); },
        v => { Reflect.set(v.operation, "extra", true); },
        v => v.operation.revision = 5,
        v => v.operation.after.rect.x = .05,
        v => v.content.projectId = createId(),
        v => { Reflect.set(v.content, "revision", null); },
        v => v.stateBase64 = 'AAAA',
        v => v.stateBase64 = 'A'.repeat(4 * Math.ceil(2097152 / 3) + 4),
        v => v.draft.title = 'Forged projection',
        v => v.content.title = 'Forged metadata title',
    ];
    for (const corrupt of corruptions) {
        const f = fixture(), bytes = Y.encodeStateAsUpdate(f.doc);
        const request = (async (path: string, body?: unknown) => {
            if (!body)
                return f.current();
            const result = f.saved(path.split('/').at(-1)!);
            corrupt(result);
            return result;
        }) as typeof api;
        const c = make(f, request), pending = c.change(f.id, f.before, f.after, 3).catch(e => e);
        try {
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        finally {
            c.destroy();
            await pending;
            f.close();
        }
    }
});
test('an exact revision hidden Highlight is rejected, while a later retained hidden Highlight confirms the original Save', async () => {
    for (const revision of [4, 6]) {
        const f = fixture();
        removeDemoHighlight(f.copy, f.id, f.placement, {});
        const request = (async (path: string, body?: unknown) => body ? f.saved(path.split('/').at(-1)!, f.copy, revision) : f.current()) as typeof api;
        const c = make(f, request), pending = c.change(f.id, f.before, f.after, 3);
        if (revision === 4) {
            const outcome = pending.catch(e => e);
            await until(() => c.view.unknown);
            c.destroy();
            await outcome;
        }
        else {
            expect((await pending).revision).toBe(4);
            expect(f.draft().chapters[0]!.screens[0]!.overlays.some(o => o.id === f.id)).toBe(false);
            c.destroy();
        }
        f.close();
    }
});
test('review returns independent full projection and settings after flush, and rejects a Guide', async () => {
    const f = fixture(), current = f.current(), order: string[] = [];
    const request = (async () => { order.push('read'); return current; }) as typeof api, c = make(f, request, async () => { order.push('flush'); });
    try {
        const review = await c.review(f.id);
        expect(order).toEqual(['flush', 'read']);
        review.before.rect.x = .7;
        review.highlight.title = 'Caller';
        review.draft.title = 'Caller';
        expect(current.draft.title).toBe('Demo');
        expect(getDraftHighlightSave(f.doc, f.id)).toEqual(f.before);
        expect(current.draft.chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)!.title).toBe('Highlight target');
        await expect(c.review(f.screen.overlays[0]!.id)).rejects.toThrow('no longer available');
    }
    finally {
        c.destroy();
        f.close();
    }
});
test('no receipt releases uncertain outcome for a fresh explicit review without another POST', async () => {
    const f = fixture();
    let posts = 0;
    const request = (async (path: string, body?: unknown) => {
        if (body) {
            posts++;
            throw Error('Lost');
        }
        return path.includes('demo-highlight-save-operations') ? { ...f.current(), operation: null, stateBase64: Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64') } : f.current();
    }) as typeof api, c = make(f, request), pending = c.change(f.id, f.before, f.after, 3).catch(e => e);
    try {
        await until(() => c.view.unknown);
        await c.check();
        expect(await pending).toBeInstanceOf(Error);
        expect(c.view.conflict).toBe(true);
        expect(c.view.unknown).toBe(false);
        expect((await c.review(f.id)).revision).toBe(3);
        expect(posts).toBe(1);
    }
    finally {
        c.destroy();
        f.close();
    }
});
test('disposed and retired rooms never merge an in-flight receipt or resolve history', async () => {
    for (const dispose of [true, false]) {
        const f = fixture(), bytes = Y.encodeStateAsUpdate(f.doc);
        let release!: (value: unknown) => void, live = true;
        const gate = new Promise(r => release = r);
        let uuid = '';
        const request = (async (path: string, body?: unknown) => {
            if (body) {
                uuid = path.split('/').at(-1)!;
                return gate;
            }
            return f.current();
        }) as typeof api, c = make(f, request, async () => { }, () => live), pending = c.change(f.id, f.before, f.after, 3).catch(e => e);
        try {
            await until(() => !!uuid);
            if (dispose)
                c.destroy();
            else
                live = false;
            release(f.saved(uuid));
            expect(await pending).toBeInstanceOf(Error);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        }
        finally {
            c.destroy();
            f.close();
        }
    }
});
test('generation retirement fences a valid old receipt without merging', async () => {
    const f = fixture(), bytes = Y.encodeStateAsUpdate(f.doc);
    let fenced = 0;
    const request = (async (path: string, body?: unknown) => {
        if (!body)
            return f.current();
        return { ...f.saved(path.split('/').at(-1)!), content: { ...f.content, generation: 2, revision: 1 } };
    }) as typeof api, c = make(f, request, async () => { }, () => true, () => fenced++);
    try {
        await expect(c.change(f.id, f.before, f.after, 3)).rejects.toThrow('earlier Draft');
        expect(fenced).toBeGreaterThan(0);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        c.destroy();
        f.close();
    }
});
test('inverse preserves original receipt root and latest own guard independently of mutable history', async () => {
    const f = fixture(), root = crypto.randomUUID(), latest = crypto.randomUUID(), entry = { operationId: root, action: 'change' as const, highlightId: f.id, before: structuredClone(f.before), after: structuredClone(f.after), sourceOperationId: root, generation: 1, revision: 4 };
    let sent: DemoHighlightSaveProposal | undefined, release!: () => void;
    const gate = new Promise<void>(r => release = r);
    const request = (async (path: string, body?: unknown) => {
        if (!body)
            return f.current();
        sent = body as DemoHighlightSaveProposal;
        return { ...f.saved(path.split('/').at(-1)!, f.doc), operation: { operationId: path.split('/').at(-1)!, action: 'undo', highlightId: f.id, before: f.after, after: f.before, sourceOperationId: root, generation: 1, revision: 4 } };
    }) as typeof api, c = make(f, request, () => gate), pending = c.inverse(entry, 'undo', latest);
    entry.sourceOperationId = crypto.randomUUID();
    entry.before.rect.x = .7;
    entry.before.title = 'Mutated original title';
    entry.before.tooltip = 'Mutated original tooltip';
    entry.after.intensity = 'low';
    entry.after.color = 'primary';
    release();
    try {
        expect((await pending).action).toBe('undo');
        expect(sent).toEqual({ generation: 1, action: 'undo', highlightId: f.id, before: f.after, after: f.before, expectedRevision: null, sourceOperationId: root, expectedOperationId: latest });
    }
    finally {
        c.destroy();
        f.close();
    }
});
test('a later malformed native rectangle is rejected even when claimed visible projection looks valid', async () => {
    const f = fixture(), bytes = Y.encodeStateAsUpdate(f.doc);
    const projection = f.draft(f.copy);
    const map = (f.copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!;
    (map.get('rect') as Y.Map<unknown>).set('width', -1);
    const request = (async (path: string, body?: unknown) => body ? {
        content: { ...f.content, revision: 6 }, draft: projection, stateBase64: Buffer.from(Y.encodeStateAsUpdate(f.copy)).toString('base64'),
        operation: { operationId: path.split('/').at(-1)!, action: 'change', highlightId: f.id, before: f.before, after: f.after, sourceOperationId: null, generation: 1, revision: 4 }
    } : f.current()) as typeof api;
    const c = make(f, request), pending = c.change(f.id, f.before, f.after, 3).catch(e => e);
    try {
        await until(() => c.view.unknown);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        c.destroy();
        await pending;
        f.close();
    }
});


test('Save preflight requires the exact current revision and full six-field literal before without any POST', async () => {
    for (const kind of ['revision', 'title', 'tooltip', 'intensity', 'color'] as const) {
        const f = fixture(), before = structuredClone(f.before);
        let posts = 0;
        if (kind === 'title') before.title = 'Different title';
        if (kind === 'tooltip') before.tooltip += ' ';
        if (kind === 'intensity') before.intensity = 'low';
        if (kind === 'color') before.color = 'highlight';
        const request = (async (_path: string, body?: unknown) => {
            if (body) {
                posts++;
                throw Error('Unexpected POST');
            }
            return f.current();
        }) as typeof api;
        const c = make(f, request);
        try {
            await expect(c.change(f.id, before, f.after, kind === 'revision' ? 2 : 3)).rejects.toThrow('reviewed Highlight');
            expect(posts).toBe(0);
            expect(c.view.pending).toBe(false);
            expect(c.view.unknown).toBe(false);
        } finally {
            c.destroy();
            f.close();
        }
    }
});
