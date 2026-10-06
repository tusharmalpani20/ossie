import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';
import { supportedCollaborationChange } from './collaboration-differences';
import { changedDemoScreens } from './collaboration-demo-screen-causality';

function fixture() {
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Explain the workspace', '', [{ assetId: createId(), width: 1200, height: 750, instruction: 'Open workspace', altText: 'Workspace', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const screen = [...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!, id = createId();
    const body = new Y.XmlFragment(), paragraph = new Y.XmlElement('paragraph'), prose = new Y.XmlText();
    prose.insert(0, 'Read the current project.', { bold: {} }); paragraph.insert(0, [prose]); body.insert(0, [paragraph]);
    const note = new Y.Map<unknown>([['id', id], ['type', 'text'], ['title', new Y.Text('Project notes')], ['body', body], ['rect', new Y.Map<unknown>([['x', .1], ['y', .2], ['width', .3], ['height', .15]])], ['enabled', true], ['screenId', screen.get('id')], ['deleted', false]]);
    overlays.set(id, note); (screen.get('overlayOrder') as Y.Array<string>).push([id]);
    return { doc, note, body, paragraph, prose, overlays, screen, id, guide: [...overlays.values()].find(value => value.get('type') === 'guide')!, saved: () => collaborationScratch(Y.encodeStateAsUpdate(doc)) };
}

test('unrelated Guide labels preserve frozen Text note XML and unchanged parent causality', () => {
    const f = fixture();
    try {
        const before = f.saved(); expect(changedDemoScreens(before, f.saved())).toEqual([]);
        (f.guide.get('title') as Y.Text).insert(0, 'Peer ');
        const after = f.saved(); expect(() => assertRawDraftRecords(before, after)).not.toThrow();
        expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
    } finally { f.doc.destroy(); }
});

test('Text note prose, formatting, geometry and same-value native replacements require explicit admission', () => {
    for (const field of ['title', 'prose', 'format', 'rect', 'bodyContainer', 'xmlContainer']) {
        const f = fixture();
        try {
            const before = f.saved();
            if (field === 'title') (f.note.get('title') as Y.Text).insert(0, 'Raw ');
            else if (field === 'prose') f.prose.insert(0, 'Raw ');
            else if (field === 'format') f.prose.format(0, 4, { italic: {} });
            else if (field === 'rect') (f.note.get('rect') as Y.Map<number>).set('x', .2);
            else {
                const p = new Y.XmlElement('paragraph'), t = new Y.XmlText(); t.insert(0, 'Read the current project.', { bold: {} }); p.insert(0, [t]);
                if (field === 'bodyContainer') { const body = new Y.XmlFragment(); body.insert(0, [p]); f.note.set('body', body); }
                else { f.body.delete(0, 1); f.body.insert(0, [p]); }
            }
            const after = f.saved(); expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
            expect(changedDemoScreens(before, after)).toEqual([f.screen.get('id') as string]);
            if (['title', 'prose', 'format', 'rect'].includes(field)) expect(supportedCollaborationChange(before.draft, after.draft)).toBe(false);
        } finally { f.doc.destroy(); }
    }
});

test('Text note temporary XML edits and tombstoned attributes remain effects despite equal canonical body', () => {
    for (const field of ['prose', 'format', 'attribute', 'child', 'title', 'rect']) {
        const f = fixture();
        try {
            const before = f.saved();
            f.doc.transact(() => {
                if (field === 'prose') { f.prose.insert(0, 'Raw '); f.prose.delete(0, 4); }
                else if (field === 'format') { f.prose.format(0, 4, { italic: {} }); f.prose.format(0, 4, { italic: null }); }
                else if (field === 'attribute') { f.paragraph.setAttribute('temporary', 'raw'); f.paragraph.removeAttribute('temporary'); }
                else if (field === 'child') { f.paragraph.insert(1, [new Y.XmlText('Raw')]); f.paragraph.delete(1, 1); }
                else if (field === 'title') { const t = f.note.get('title') as Y.Text; t.insert(0, 'Raw '); t.delete(0, 4); }
                else { const r = f.note.get('rect') as Y.Map<number>; r.set('x', .2); r.set('x', .1); }
            });
            const after = f.saved(); expect(after.draft).toEqual(before.draft);
            expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
            expect(changedDemoScreens(before, after)).toEqual([f.screen.get('id') as string]);
        } finally { f.doc.destroy(); }
    }
});

test('hidden Text note native prose remains frozen rather than disappearing from admission', () => {
    const f = fixture();
    try {
        f.note.set('deleted', true); const order = f.screen.get('overlayOrder') as Y.Array<string>; order.delete(order.length - 1, 1);
        const before = f.saved(); f.prose.insert(0, 'Hidden '); const after = f.saved();
        expect(after.draft).toEqual(before.draft);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    } finally { f.doc.destroy(); }
});
