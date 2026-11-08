import { legacyParagraph } from './test-legacy-body';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoTextNote, removeDemoTextNote, canonicalInitialDemoTextNote, demoTextNoteRecords, type DemoDraft, type DemoTextNoteOperation, type DemoTextNoteProposal, type DemoTextNoteStatus, type DemoTextNotePlacement } from '@ossie/shared';
import { api, ApiError } from './api';
import { DraftDemoTextNoteController } from './draft-demo-text-note-controller';
import { demoTextNoteDigest } from './draft-demo-text-note-result';
function fixture() {
    const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', 'Original', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const draft = () => { const value = decodeDraft(Y.encodeStateAsUpdate(doc)); if (value.kind !== 'demo') throw Error('Demo required'); return value; };
    const screen = draft().chapters[0]!.screens[0]!, id = createId(), content = { id: createId(), projectId: createId(), kind: 'demo' as const, title: 'Demo', generation: 1, revision: 3 }, input = { title: ' Caption ', rect: { x: .2, y: .3, width: .4, height: .1 } }, gap: DemoTextNotePlacement = { screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null };
    const current = (): DemoTextNoteStatus => ({ content: { ...content }, draft: draft(), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation: null });
    return { doc, draft, screen, id, content, input, gap, current };
}
function clone(doc: Y.Doc) { const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc)); return copy; }
function saved(f: ReturnType<typeof fixture>) { const copy = clone(f.doc); createDemoTextNote(copy, f.id, f.input, f.gap, {}); return copy; }
async function receipt(f: ReturnType<typeof fixture>, uuid: string): Promise<DemoTextNoteOperation> { return { operationId: uuid, action: 'create', noteId: f.id, placement: f.gap, noteDigest: await demoTextNoteDigest(canonicalInitialDemoTextNote(f.id, f.input)), sourceOperationId: null, generation: 1, revision: 4 }; }
function response(f: ReturnType<typeof fixture>, doc: Y.Doc, operation: DemoTextNoteOperation, revision = operation.revision, generation = 1): DemoTextNoteStatus {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo') throw Error('Demo required');
    return { content: { ...f.content, title: draft.title, revision, generation }, draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), operation };
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, opts: { current?: () => boolean; older?: () => void; denied?: () => void; authority?: () => Promise<void>; flush?: () => Promise<void> } = {}) {
    return new DraftDemoTextNoteController(f.content.id, 1, f.doc, {} as never, () => {}, opts.authority ?? (async () => {}), () => true, opts.flush ?? (async () => {}), request, opts.denied ?? (() => {}), opts.current ?? (() => true), opts.older ?? (() => {}));
}
async function until(check: () => boolean) { for (let i = 0; i < 100 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 1)); expect(check()).toBe(true); }

test('Note Create freezes only name/rect and exact gap; lost acknowledgement recovers once by exact UUID GET', async () => {
    const f = fixture(), copy = saved(f); let posts = 0, gets = 0, uuid = '', sent: unknown;
    const request = (async (path: string, body?: unknown) => {
        if (path === `/api/contents/${f.content.id}`) return f.current();
        if (body) { sent = body; uuid = path.split('/').at(-1)!; posts++; throw Error('Lost response'); }
        gets++; expect(path).toBe(`/api/contents/${f.content.id}/demo-text-note-operations/${uuid}?generation=1`); return response(f, copy, await receipt(f, uuid));
    }) as typeof api;
    const c = controller(f, request), input = structuredClone(f.input), gap = { ...f.gap }, outcome = c.create(input, gap, 3);
    input.title = 'Caller mutation'; input.rect.x = 0; gap.previousOverlayId = null;
    try {
        await until(() => c.view.unknown);
        expect(sent).toEqual({ generation: 1, action: 'create', noteId: null, note: { title: 'Caption', rect: f.input.rect }, placement: f.gap, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
        await c.check(); expect((await outcome).noteId).toBe(f.id); expect(posts).toBe(1); expect(gets).toBe(1);
        expect(demoTextNoteRecords(f.doc)[0]!.note.body).toEqual({ type: 'doc', content: [{ type: 'markdown', text: '' }] });
    } finally { c.destroy(); copy.destroy(); f.doc.destroy(); }
});
test('rich padded Note Delete reviews and freezes full literal markup while sending no body substitution', async () => {
    const f = fixture(); createDemoTextNote(f.doc, f.id, f.input, f.gap, {});
    const native = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, fragment = native.get('body') as Y.XmlFragment, text = new Y.XmlText();
    text.insert(0, '<script>literal</script>', { italic: {} }); legacyParagraph(fragment).insert(0, [text]); (native.get('title') as Y.Text).insert(0, '  ');
    const original = demoTextNoteRecords(f.doc)[0]!.note, copy = clone(f.doc); removeDemoTextNote(copy, f.id, f.gap, {});
    let release!: () => void, held = Promise.resolve(), sent: unknown;
    const request = (async (path: string, body?: unknown) => { if (!body) return f.current(); sent = body; const op = { ...await receipt(f, path.split('/').at(-1)!), action: 'delete' as const, noteDigest: await demoTextNoteDigest(JSON.stringify(original)) }; return response(f, copy, op); }) as typeof api;
    const c = controller(f, request, { flush: () => held });
    try {
        await expect(c.reviewDeletion(f.screen.overlays[0]!.id)).rejects.toThrow('unavailable');
        const review = await c.reviewDeletion(f.id); expect(review.note).toEqual(original);
        held = new Promise(resolve => release = resolve); const outcome = c.delete(f.id, review.placement, review.revision, review.note);
        review.note.title = 'Changed'; review.note.body.content = []; review.note.rect.x = 0; release();
        expect((await outcome).action).toBe('delete'); expect(sent).toMatchObject({ note: null, noteId: f.id, expectedRevision: 3 });
        expect(demoTextNoteRecords(f.doc)[0]!.note).toEqual(original); expect(demoTextNoteRecords(f.doc)[0]!.deleted).toBe(true);
    } finally { release?.(); c.destroy(); copy.destroy(); f.doc.destroy(); }
});
test('formatting-only stale Delete review and revision changes stop before POST', async () => {
    for (const kind of ['format', 'revision'] as const) {
        const f = fixture(); createDemoTextNote(f.doc, f.id, f.input, f.gap, {});
        const fragment = (f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.get('body') as Y.XmlFragment, text = new Y.XmlText(); text.insert(0, 'Same words', { bold: {} }); legacyParagraph(fragment).insert(0, [text]);
        let posts = 0; const request = (async (_path: string, body?: unknown) => { if (body) { posts++; throw Error('Unexpected POST'); } return f.current(); }) as typeof api, c = controller(f, request);
        try {
            const review = await c.reviewDeletion(f.id);
            if (kind === 'format') text.format(0, text.length, { bold: null, italic: {} }); else f.content.revision++;
            await expect(c.delete(f.id, review.placement, review.revision, review.note)).rejects.toThrow('reviewed Text note'); expect(posts).toBe(0); expect(c.view.unknown).toBe(false);
        } finally { c.destroy(); f.doc.destroy(); }
    }
});
test('inverse freezes source/latest UUIDs; forged source or hidden rich digest never merges', async () => {
    for (const corrupt of ['none', 'source', 'payload'] as const) {
        const f = fixture(); createDemoTextNote(f.doc, f.id, f.input, f.gap, {}); const copy = clone(f.doc); removeDemoTextNote(copy, f.id, f.gap, {});
        if (corrupt === 'payload') { const body = (copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.get('body') as Y.XmlFragment, peer = new Y.XmlText(); peer.insert(0, 'Changed rich payload', { bold: {} }); legacyParagraph(body).insert(0, [peer]); }
        const source = crypto.randomUUID(), latest = crypto.randomUUID(), original = await receipt(f, source); let sent: unknown;
        const request = (async (path: string, body?: unknown) => { if (!body) return f.current(); sent = body; return response(f, copy, { ...original, operationId: path.split('/').at(-1)!, action: 'remove', sourceOperationId: corrupt === 'source' ? crypto.randomUUID() : source, revision: 5 }); }) as typeof api;
        let release!: () => void; const held = new Promise<void>(resolve => release = resolve), c = controller(f, request, { flush: () => held }), before = Y.encodeStateAsUpdate(f.doc), entry = { ...original, sourceOperationId: source }, outcome = c.inverse(entry, 'undo', latest).catch(error => error);
        entry.sourceOperationId = crypto.randomUUID(); entry.noteDigest = 'a'.repeat(64); entry.placement = { ...f.gap, previousOverlayId: null }; release();
        try {
            if (corrupt !== 'none') { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
            else { expect((await outcome).action).toBe('remove'); expect(sent).toMatchObject({ sourceOperationId: source, expectedOperationId: latest, placement: f.gap }); }
        } finally { c.destroy(); await outcome; copy.destroy(); f.doc.destroy(); }
    }
});
test('later peer body and local summary merge without deriving immutable creation from current prose', async () => {
    const f = fixture(), copy = saved(f), fragment = (copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.get('body') as Y.XmlFragment, text = new Y.XmlText(); text.insert(0, 'Peer body', { bold: {} }); legacyParagraph(fragment).insert(0, [text]);
    const request = (async (path: string, body?: unknown) => { if (!body) return f.current(); (f.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Local '); return response(f, copy, await receipt(f, path.split('/').at(-1)!), 6); }) as typeof api, c = controller(f, request);
    try { expect((await c.create(f.input, f.gap, 3)).action).toBe('create'); expect(f.draft().summary).toBe('Local Original'); expect(demoTextNoteRecords(f.doc)[0]!.note.body).toMatchObject({ content: [{ content: [{ text: 'Peer body', marks: [{ type: 'bold' }] }] }] }); }
    finally { c.destroy(); copy.destroy(); f.doc.destroy(); }
});
test('authoritative absence releases unknown without resend;401 clears the pending attempt', async () => {
    for (const denied of [false, true]) {
        const f = fixture(); let posts = 0, denials = 0;
        const request = (async (path: string, body?: unknown) => { if (path === `/api/contents/${f.content.id}`) return f.current(); if (body) { posts++; throw Error('Lost'); } if (denied) throw new ApiError('Signed out', 401); return f.current(); }) as typeof api, c = controller(f, request, { denied: () => denials++ }), outcome = c.create(f.input, f.gap, 3).catch(error => error);
        try { await until(() => c.view.unknown); await c.check(); expect(await outcome).toBeInstanceOf(Error); expect(posts).toBe(1); expect(c.view.unknown).toBe(false); expect(denials).toBe(denied ? 1 : 0); }
        finally { c.destroy(); f.doc.destroy(); }
    }
});
test('retired room, destroyed controller and newer generation never register old outcomes or merge bytes', async () => {
    for (const kind of ['retired', 'destroyed', 'generation'] as const) {
        const f = fixture(), copy = saved(f), before = Y.encodeStateAsUpdate(f.doc); let entered = false, older = 0, release!: () => void; const held = new Promise<void>(resolve => release = resolve);
        const request = (async (path: string, body?: unknown) => { if (!body) return f.current(); entered = true; await held; if (kind === 'generation') return response(f, copy, await receipt(f, path.split('/').at(-1)!), 1, 2); return response(f, copy, await receipt(f, path.split('/').at(-1)!)); }) as typeof api;
        const c = controller(f, request, { current: () => kind !== 'retired', older: () => older++ }), outcome = c.create(f.input, f.gap, 3).catch(error => error);
        try { await until(() => entered); if (kind === 'destroyed') c.destroy(); release(); expect(await outcome).toBeInstanceOf(Error); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); expect(older > 0).toBe(kind === 'generation'); }
        finally { release(); c.destroy(); copy.destroy(); f.doc.destroy(); }
    }
});


test('malformed latest inverse guard fails before POST instead of weakening the original source', async () => {
    const f = fixture(); createDemoTextNote(f.doc, f.id, f.input, f.gap, {}); let posts = 0;
    const source = crypto.randomUUID(), original = await receipt(f, source);
    const request = (async (_path: string, body?: unknown) => { if (body) posts++; return f.current(); }) as typeof api, c = controller(f, request);
    try { await expect(c.inverse({ ...original, sourceOperationId: source }, 'undo', 'not-a-uuid')).rejects.toThrow(); expect(posts).toBe(0); }
    finally { c.destroy(); f.doc.destroy(); }
});
