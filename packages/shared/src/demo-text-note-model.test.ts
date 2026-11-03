import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoCta, createDemoHighlight, type DraftBody, type DemoTextNote } from './index';
import { DRAFT_MAX_CANONICAL_BYTES, DRAFT_MAX_STATE_BYTES, materializeDraft } from './draft-validation';

function element(name: string, children: (Y.XmlElement | Y.XmlText)[] = [], attributes: Record<string, string | number> = {}) {
    const node = new Y.XmlElement(name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value as string);
    node.insert(0, children);
    return node;
}
function text(value: string, attributes?: Record<string, unknown>) {
    const node = new Y.XmlText(); node.insert(0, value, attributes); return node;
}
const rect = { x: .1, y: .2, width: .3, height: .4 };
const emptyBody: DraftBody = { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
function fixture(children: (Y.XmlElement | Y.XmlText)[] = [element('paragraph')]) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Mixed Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const [screenId, screen] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!;
    const order = screen.get('overlayOrder') as Y.Array<string>, ctaId = createId(), highlightId = createId();
    createDemoCta(doc, ctaId, { title: 'Continue', accessibleText: 'Finish Demo', rect, destination: { type: 'finish' }, style: 'neutral' }, { screenId, previousOverlayId: order.get(0), nextOverlayId: null }, {});
    createDemoHighlight(doc, highlightId, { title: 'Target', tooltip: '', rect, style: 'outline', intensity: 'medium', color: 'highlight' }, { screenId, previousOverlayId: ctaId, nextOverlayId: null }, {});
    const baseline = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (baseline.kind !== 'demo') throw Error('Expected Demo baseline');
    const id = createId(), body = new Y.XmlFragment(); body.insert(0, children);
    const map = new Y.Map<unknown>([['id', id], ['type', 'text'], ['title', new Y.Text(' Caption ')], ['body', body], ['rect', new Y.Map(Object.entries(rect))], ['enabled', true], ['screenId', screenId], ['deleted', false]]);
    overlays.set(id, map); order.insert(1, [id]);
    return { doc, root, overlays, screenId, screen, order, id, body, map, baseline };
}
function read(doc: Y.Doc) { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo') throw Error('Expected Demo'); return draft; }
function note(f: ReturnType<typeof fixture>): DemoTextNote { return { id: f.id, type: 'text', title: ' Caption ', body: emptyBody, rect, enabled: true }; }

test('Text note decoder admits permanent native ownership and an empty paragraph without changing existing mixed canonical bytes', () => {
    const f = fixture();
    try {
        const result = read(f.doc), overlays = result.chapters[0]!.screens[0]!.overlays;
        expect(overlays[1]).toEqual(note(f));
        if (f.baseline.kind !== 'demo') throw Error('Expected baseline Demo');
        expect(overlays.filter(o => o.id !== f.id).map(o => JSON.stringify(o))).toEqual(f.baseline.chapters[0]!.screens[0]!.overlays.map(o => JSON.stringify(o)));
        expect(materializeDraft(f.doc)).toEqual(result);
        expect((f.map.get('title') as Y.Text).toString()).toBe(' Caption ');
        expect(f.map.get('body')).toBe(f.body);
    } finally { f.doc.destroy(); }
});

test('Text note rich projection uses the established safe XML grammar and preserves script-looking text literally', () => {
    const f = fixture([element('heading', [text('Caption')], { level: 2 }), element('paragraph', [text('<script>alert(1)</script>', { bold: {} }), element('hardBreak'), text('more', { italic: {} })]), element('orderedList', [element('listItem', [element('paragraph', [text('Read')])])], { start: 3 }), element('paragraph', [text('Source', { link: { href: 'https://example.test/source' } })])]);
    try {
        expect(read(f.doc).chapters[0]!.screens[0]!.overlays[1]).toEqual({ ...note(f), body: { type: 'doc', content: [
            { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Caption' }] },
            { type: 'paragraph', content: [{ type: 'text', text: '<script>alert(1)</script>', marks: [{ type: 'bold' }] }, { type: 'hardBreak' }, { type: 'text', text: 'more', marks: [{ type: 'italic' }] }] },
            { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read' }] }] }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Source', marks: [{ type: 'link', attrs: { href: 'https://example.test/source', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }] }] },
        ] } });
    } finally { f.doc.destroy(); }
});

test('visible and hidden Text notes reject invalid payload rather than hiding invalid retained records', () => {
    const mutations: ((f: ReturnType<typeof fixture>) => void)[] = [
        f => f.map.set('destination', new Y.Map()), f => f.map.set('trigger', 'click'), f => f.map.set('enabled', false),
        f => f.map.delete('screenId'), f => f.map.set('screenId', createId()), f => f.map.delete('deleted'), f => f.map.set('deleted', 'false'),
        f => f.map.set('title', new Y.XmlText('Caption')), f => (f.map.get('title') as Y.Text).format(0, 1, { bold: true }),
        f => f.map.set('title', new Y.Text(' ')), f => f.map.set('title', new Y.Text('null\0byte')), f => f.map.set('title', new Y.Text('😀'.repeat(1001))),
        f => (f.map.get('rect') as Y.Map<unknown>).set('width', 0), f => (f.map.get('rect') as Y.Map<unknown>).set('x', .9),
        f => (f.map.get('rect') as Y.Map<unknown>).set('height', Infinity), f => (f.map.get('rect') as Y.Map<unknown>).set('style', 'injected'),
        f => f.map.set('body', new Y.Text('plain')), f => { f.body.delete(0, f.body.length); },
        f => { f.body.delete(0, f.body.length); f.body.insert(0, [element('script', [text('bad')])]); },
        f => (f.body.get(0) as Y.XmlElement).setAttribute('onclick', 'bad'),
        f => (f.body.get(0) as Y.XmlElement).insert(0, [text('bad', { link: { href: 'javascript:alert(1)' } })]),
    ];
    for (const hidden of [false, true]) for (const mutate of mutations) {
        const f = fixture();
        try {
            if (hidden) { f.map.set('deleted', true); f.order.delete(1, 1); expect(read(f.doc)).toEqual(f.baseline); }
            else expect(read(f.doc).chapters[0]!.screens[0]!.overlays[1]).toEqual(note(f));
            mutate(f); expect(() => materializeDraft(f.doc)).toThrow(); expect(() => read(f.doc)).toThrow();
        } finally { f.doc.destroy(); }
    }
});

test('Text note scalar names and body character limits are enforced at visible and retained boundaries', () => {
    const invalid = fixture();
    try { invalid.map.set('title', new Y.Text('\ud800')); expect(() => materializeDraft(invalid.doc)).toThrow(); } finally { invalid.doc.destroy(); }
    const f = fixture([element('paragraph', [text('x'.repeat(100_000))])]);
    try {
        f.map.set('title', new Y.Text('😀'.repeat(1000)));
        expect(read(f.doc).chapters[0]!.screens[0]!.overlays[1]).toMatchObject({ title: '😀'.repeat(1000) });
        (f.body.get(0) as Y.XmlElement).insert(1, [text('x')]);
        expect(() => read(f.doc)).toThrow();
        f.map.set('deleted', true); f.order.delete(1, 1);
        expect(() => read(f.doc)).toThrow();
    } finally { f.doc.destroy(); }
});

test('retained Text note bodies remain included in aggregate canonical and encoded limits', () => {
    const f = fixture();
    try {
        expect(() => read(f.doc)).not.toThrow();
        f.map.set('deleted', true); f.order.delete(1, 1);
        expect(read(f.doc)).toEqual(f.baseline);
        // Individually valid hidden bodies must not bypass the aggregate budget.
        for (let i = 0; i < Math.ceil(DRAFT_MAX_CANONICAL_BYTES / 100_000) + 1; i++) {
            const id = createId(), body = new Y.XmlFragment(); body.insert(0, [element('paragraph', [text('x'.repeat(100_000))])]);
            f.overlays.set(id, new Y.Map<unknown>([['id', id], ['type', 'text'], ['title', new Y.Text('Retained caption')], ['body', body], ['rect', new Y.Map(Object.entries(rect))], ['enabled', true], ['screenId', f.screenId], ['deleted', true]]));
        }
        expect(() => materializeDraft(f.doc)).toThrow();
    } finally { f.doc.destroy(); }
    const retained = fixture();
    try {
        expect(() => read(retained.doc)).not.toThrow();
        const summary = retained.root.get('summary') as Y.Text;
        // gc:false tombstones exercise encoded bytes independently of canonical prose.
        const padded = new Y.Doc({ gc: false });
        try {
            Y.applyUpdate(padded, Y.encodeStateAsUpdate(retained.doc));
            const label = padded.getMap('draft').get('summary') as Y.Text;
            label.insert(0, 'x'.repeat(DRAFT_MAX_STATE_BYTES)); label.delete(0, DRAFT_MAX_STATE_BYTES);
            expect(label.toString()).toBe(summary.toString());
            expect(() => decodeDraft(Y.encodeStateAsUpdate(padded))).toThrow();
        } finally { padded.destroy(); }
    } finally { retained.doc.destroy(); }
});

import { createDemoTextNote, initialDemoTextNote, canonicalInitialDemoTextNote, demoTextNoteRecords, validateDemoTextNoteInput } from './index';
const input = { title: ' New caption ', rect: { x: .4, y: .4, width: .2, height: .2 } };
test('trusted Text note creation inserts an independent empty Markdown source at the exact reviewed mixed gap', () => {
    const f = fixture();
    try {
        const id = createId(), proposed = structuredClone(input), placement = { screenId: f.screenId, previousOverlayId: f.id, nextOverlayId: f.order.get(2) };
        const before = read(f.doc).chapters[0]!.screens[0]!.overlays.map(o => JSON.stringify(o));
        const result = createDemoTextNote(f.doc, id, proposed, placement, {});
        expect(result.note).toEqual({ id, type: 'text', title: 'New caption', body: {type:'doc',content:[{type:'markdown',text:''}]}, rect: input.rect, enabled: true });
        expect(canonicalInitialDemoTextNote(id, input)).toBe(JSON.stringify(result.note));
        expect(result.placement).toEqual(placement);
        proposed.rect.x = .1; result.note.rect.x = .1; result.placement.screenId = createId();
        expect(read(f.doc).chapters[0]!.screens[0]!.overlays.filter(o => o.id !== id).map(o => JSON.stringify(o))).toEqual(before);
        expect(demoTextNoteRecords(f.doc).find(r => r.id === id)).toEqual({ id, screenId: f.screenId, deleted: false, note: initialDemoTextNote(id, input) });
        const map = f.overlays.get(id)!;
        expect(map.get('title')).toBeInstanceOf(Y.Text);
        expect(map.get('body')).toBeInstanceOf(Y.XmlFragment);
        expect(map.get('rect')).toBeInstanceOf(Y.Map);
        for (const key of ['title', 'body', 'rect']) expect(map.get(key)).not.toBe(f.map.get(key));
        const bytes = Y.encodeStateAsUpdate(f.doc);
        for (const [target, gap] of [[createId(), placement], [f.id, { screenId: f.screenId, previousOverlayId: null, nextOverlayId: f.order.get(0) }]] as const)
            expect(() => createDemoTextNote(f.doc, target, input, gap, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally { f.doc.destroy(); }
});

test('Text note creation accepts only name and strict source rectangle, not caller-provided body or actions', () => {
    expect(validateDemoTextNoteInput(input)).toEqual({ title: 'New caption', rect: input.rect });
    for (const bad of [{ ...input, body: emptyBody }, { ...input, destination: { type: 'finish' } }, { ...input, title: ' ' }, { ...input, title: '\ud800' }, { ...input, title: '😀'.repeat(1001) }, { ...input, rect: { ...input.rect, [Symbol('extra')]: 1 } }, { ...input, [Symbol('extra')]: 1 }]) expect(() => validateDemoTextNoteInput(bad)).toThrow();
    const f = fixture();
    try {
        const before = Y.encodeStateAsUpdate(f.doc);
        expect(() => createDemoTextNote(f.doc, createId(), input, { screenId: f.screenId, previousOverlayId: null, nextOverlayId: f.order.get(0) }, null!)).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { f.doc.destroy(); }
});

test('trusted Text note creation rejects exact encoded and canonical budget overflow without touching live bytes', () => {
    const f = fixture(); let padded: Y.Doc | undefined;
    try {
        const source = Y.encodeStateAsUpdate(f.doc); let size = DRAFT_MAX_STATE_BYTES - source.byteLength;
        for (let i = 0; i < 5; i++) {
            padded?.destroy(); padded = new Y.Doc({ gc: false }); Y.applyUpdate(padded, source); padded.clientID = f.doc.clientID;
            const summary = padded.getMap('draft').get('summary') as Y.Text; summary.insert(0, 'x'.repeat(size)); summary.delete(0, size);
            const difference = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(padded).byteLength;
            if (!difference) break; size += difference;
        }
        const bytes = Y.encodeStateAsUpdate(padded!);
        expect(bytes.byteLength).toBe(DRAFT_MAX_STATE_BYTES); expect(() => materializeDraft(padded!)).not.toThrow();
        expect(() => createDemoTextNote(padded!, createId(), input, { screenId: f.screenId, previousOverlayId: f.order.get(f.order.length - 1), nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(padded!)).toEqual(bytes);
    } finally { padded?.destroy(); f.doc.destroy(); }
    const canonical = fixture();
    try {
        // Keep each visible body individually valid while reaching the aggregate byte limit.
        for (let i = 0; i < 10; i++) {
            const id = createId(); createDemoTextNote(canonical.doc, id, input, { screenId: canonical.screenId, previousOverlayId: canonical.order.get(canonical.order.length - 1), nextOverlayId: null }, {});
            const fragment = canonical.overlays.get(id)!.get('body') as Y.XmlFragment;
            (fragment.get(0) as Y.XmlElement).insert(0, [text('x'.repeat(100_000))]);
        }
        (canonical.body.get(0) as Y.XmlElement).insert(0, [text('x')]);
        const remaining = DRAFT_MAX_CANONICAL_BYTES - new TextEncoder().encode(JSON.stringify(materializeDraft(canonical.doc))).byteLength;
        expect(remaining).toBeGreaterThan(0); expect(remaining).toBeLessThan(100_000);
        ((canonical.body.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(1, 'x'.repeat(remaining));
        expect(new TextEncoder().encode(JSON.stringify(materializeDraft(canonical.doc))).byteLength).toBe(DRAFT_MAX_CANONICAL_BYTES);
        const before = Y.encodeStateAsUpdate(canonical.doc);
        expect(() => createDemoTextNote(canonical.doc, createId(), input, { screenId: canonical.screenId, previousOverlayId: canonical.order.get(canonical.order.length - 1), nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(canonical.doc)).toEqual(before);
    } finally { canonical.doc.destroy(); }
});

test('retained note records count toward the shared Overlay cap before trusted allocation', () => {
    const f = fixture();
    try {
        while (f.overlays.size < 200) {
            const id = createId(), body = new Y.XmlFragment(); body.insert(0, [element('paragraph')]);
            f.overlays.set(id, new Y.Map<unknown>([['id', id], ['type', 'text'], ['title', new Y.Text('Retained caption')], ['body', body], ['rect', new Y.Map(Object.entries(rect))], ['enabled', true], ['screenId', f.screenId], ['deleted', true]]));
        }
        expect(() => read(f.doc)).not.toThrow();
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => createDemoTextNote(f.doc, createId(), input, { screenId: f.screenId, previousOverlayId: f.order.get(f.order.length - 1), nextOverlayId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally { f.doc.destroy(); }
});
