import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { materializeDraft } from './draft-validation';
import { buildCaptureDraft, createId, decodeDraft, ActorDraftUndo, prepareDemoGuideBodies } from './index';
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state); const [id, guide] = [...(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>)][0]!; return { doc, id, guide }; }
test('capture installs retained plain text body and native actor editing remains canonical string', () => {
    const f = fixture(), undo = new ActorDraftUndo(f.doc);
    try {
        expect(f.guide.get('body')).toBeInstanceOf(Y.Text);
        const body = f.guide.get('body') as Y.Text, id = body._item!.id;
        expect(undo.edit({ type: 'guide', id: f.id, field: 'body' }, 'First line\nEmoji 🐙')).toBe(true);
        const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        if (draft.kind !== 'demo')
            throw Error();
        expect(requireGuide(draft.chapters[0]!.screens[0]!.overlays[0]!).body).toBe('First line\nEmoji 🐙');
        undo.undo();
        expect(body.toString()).toBe('');
        expect(body._item!.id).toEqual(id);
        undo.redo();
        expect(body.toString()).toBe('First line\nEmoji 🐙');
    }
    finally {
        undo.destroy();
        f.doc.destroy();
    }
});
test('legacy preparation preserves canonical bytes, identities and is idempotent', () => {
    const f = fixture();
    try {
        f.guide.set('body', '');
        const before = JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(f.doc))), map = f.guide._item!.id, title = (f.guide.get('title') as Y.Text)._item!.id;
        expect(prepareDemoGuideBodies(f.doc)).toBe(true);
        expect(JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(f.doc)))).toBe(before);
        expect(f.guide._item!.id).toEqual(map);
        expect((f.guide.get('title') as Y.Text)._item!.id).toEqual(title);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(prepareDemoGuideBodies(f.doc)).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test.each(['scalar', 'xml', 'null', 'format', 'embed', 'nul', 'unicode', 'oversize'])('Guide body rejects unsupported %s representation', kind => {
    const f = fixture();
    try {
        const body = new Y.Text();
        if (kind === 'scalar')
            f.guide.set('body', 'nonempty');
        else if (kind === 'xml')
            f.guide.set('body', new Y.XmlText('plain'));
        else if (kind === 'null')
            f.guide.set('body', null);
        else {
            f.guide.set('body', body);
            if (kind === 'format')
                body.insert(0, 'plain', { bold: true });
            else if (kind === 'embed')
                body.insertEmbed(0, { image: 'private' });
            else
                body.insert(0, kind === 'nul' ? 'a\0b' : kind === 'unicode' ? '\ud800' : 'x'.repeat(100001));
        }
        expect(() => kind === 'unicode' ? materializeDraft(f.doc) : decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('optional body maximum and no-op writes preserve native history', () => {
    const f = fixture(), undo = new ActorDraftUndo(f.doc);
    try {
        expect(undo.edit({ type: 'guide', id: f.id, field: 'body' }, 'x'.repeat(100000))).toBe(true);
        expect(() => undo.edit({ type: 'guide', id: f.id, field: 'body' }, 'x'.repeat(100001))).toThrow();
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(undo.edit({ type: 'guide', id: f.id, field: 'body' }, 'x'.repeat(100000))).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
        undo.undo();
        expect((f.guide.get('body') as Y.Text).toString()).toBe('');
    }
    finally {
        undo.destroy();
        f.doc.destroy();
    }
});
