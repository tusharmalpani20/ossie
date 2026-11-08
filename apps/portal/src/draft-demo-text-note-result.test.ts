import { legacyParagraph } from './test-legacy-body';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createDemoTextNote, createId, decodeDraft, canonicalInitialDemoTextNote, demoTextNoteRecords, removeDemoTextNote, type DemoDraft, type DemoTextNoteProposal, type DemoTextNoteStatus } from '@ossie/shared';
import { demoTextNoteDigest, validateDemoTextNoteResult, validateDemoTextNoteMerge } from './draft-demo-text-note-result';
function read(doc: Y.Doc): DemoDraft { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo') throw Error('Demo required'); return draft; }
async function fixture(rich = false) {
    const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const screen = read(doc).chapters[0]!.screens[0]!, id = createId(), uuid = crypto.randomUUID(), input = { title: 'Caption', rect: { x: .1, y: .2, width: .3, height: .4 } }, placement = { screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null };
    createDemoTextNote(doc, id, input, placement, {});
    const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, body = map.get('body') as Y.XmlFragment;
    if (rich) { (map.get('title') as Y.Text).insert(0, '  '); const text = new Y.XmlText(); text.insert(0, '<script>literal</script>', { bold: {} }); legacyParagraph(body).insert(0, [text]); }
    const proposal: DemoTextNoteProposal = { generation: 1, action: rich ? 'delete' : 'create', noteId: rich ? id : null, note: rich ? null : input, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
    const digest = await demoTextNoteDigest(rich ? JSON.stringify(demoTextNoteRecords(doc)[0]!.note) : canonicalInitialDemoTextNote(id, input));
    if (rich) removeDemoTextNote(doc, id, placement, {});
    const value: DemoTextNoteStatus = { operation: { operationId: uuid, action: proposal.action, noteId: id, placement, noteDigest: digest, sourceOperationId: null, generation: 1, revision: 4 }, content: { id: createId(), projectId: createId(), kind: 'demo', title: 'Demo', revision: 4, generation: 1 }, draft: read(doc), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64') };
    return { doc, id, body, map, value, attempt: { id: uuid, proposal, expectedDigest: rich ? digest : null } };
}
test('Note receipt admission confirms empty Create and exact rich padded Delete without flattening body', async () => {
    for (const rich of [false, true]) { const f = await fixture(rich); try { expect((await validateDemoTextNoteResult(f.value, f.attempt, 1)).operation).toEqual(f.value.operation!); } finally { f.doc.destroy(); } }
});
test('formatting-only retained changes cannot satisfy a full Delete digest even with equal visible words', async () => {
    const f = await fixture(true);
    try {
        const text = legacyParagraph(f.body).get(0) as Y.XmlText; text.format(0, text.length, { bold: null, italic: {} });
        f.value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');
        await expect(validateDemoTextNoteResult(f.value, f.attempt, 1)).rejects.toThrow();
    } finally { f.doc.destroy(); }
});
test('Note result rejects forged source/UUID/digest/revision and malformed current projection', async () => {
    for (const kind of ['source', 'uuid', 'digest', 'revision', 'projection', 'body'] as const) {
        const f = await fixture();
        try {
            if (kind === 'source') f.value.operation!.sourceOperationId = crypto.randomUUID();
            if (kind === 'uuid') f.value.operation!.operationId = crypto.randomUUID();
            if (kind === 'digest') f.value.operation!.noteDigest = 'a'.repeat(64);
            if (kind === 'revision') f.value.operation!.revision = 5;
            if (kind === 'projection') f.value.draft.summary = 'Forged';
            if (kind === 'body') { f.map.set('body', new Y.Text('flattened')); f.value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64'); }
            await expect(validateDemoTextNoteResult(f.value, f.attempt, 1)).rejects.toThrow();
        } finally { f.doc.destroy(); }
    }
});
test('later strict peer rich prose keeps the immutable empty creation receipt independent', async () => {
    const f = await fixture();
    try {
        const text = new Y.XmlText(); text.insert(0, 'Peer prose', { italic: {} }); legacyParagraph(f.body).insert(0, [text]);
        f.value.content.revision = 5; f.value.draft = read(f.doc); f.value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');
        expect((await validateDemoTextNoteResult(f.value, f.attempt, 1)).operation).toEqual(f.value.operation!);
    } finally { f.doc.destroy(); }
});


test('merge preflight preserves peer XML formatting but rejects malformed retained native body without touching live bytes', async () => {
    const f = await fixture();
    try {
        const bytes = Y.encodeStateAsUpdate(f.doc), peer = new Y.XmlText(); peer.insert(0, 'Peer', { italic: {} }); legacyParagraph(f.body).insert(0, [peer]);
        validateDemoTextNoteMerge(f.doc, bytes, f.id, f.attempt.proposal.placement.screenId); Y.applyUpdate(f.doc, bytes);
        expect(demoTextNoteRecords(f.doc)[0]!.note.body).toMatchObject({ content: [{ content: [{ text: 'Peer', marks: [{ type: 'italic' }] }] }] });
        f.map.set('body', new Y.Text('flattened')); const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => validateDemoTextNoteMerge(f.doc, bytes, f.id, f.attempt.proposal.placement.screenId)).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});
