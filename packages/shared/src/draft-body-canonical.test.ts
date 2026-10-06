import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { materializeDraftBody } from './draft-body-validation';
import { draftBodyToNative, validateCanonicalDraftBody, type DraftBody, type DraftBodyMark } from './index';
import { DRAFT_MAX_CANONICAL_BYTES } from './draft-validation';

const empty: DraftBody = { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
function projection(value: unknown) {
    const fragment = draftBodyToNative(value), doc = new Y.Doc();
    try { doc.getMap('fixture').set('body', fragment); return materializeDraftBody(fragment); } finally { doc.destroy(); }
}
const link: Extract<DraftBodyMark, { type: 'link' }>['attrs'] = { href: 'https://example.test/source?q=caption#details', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null };
const rich: DraftBody = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Heading' }] },
    { type: 'heading', attrs: { level: 3 }, content: [] },
    { type: 'paragraph', content: [{ type: 'text', text: '<script>literal</script>', marks: [{ type: 'bold' }, { type: 'italic' }, { type: 'link', attrs: link }] }, { type: 'hardBreak' }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [] }, { type: 'orderedList', attrs: { start: 4 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Nested' }] }] }] }] }] },
] };

test('canonical body conversion supports empty paragraph, full safe grammar and reordered object keys', () => {
    expect(projection(empty)).toEqual(empty);
    expect(projection(rich)).toEqual(rich);
    const reordered: DraftBody = { content: [{ content: [{ text: 'Literal', type: 'text' }], type: 'paragraph' }], type: 'doc' };
    expect(projection(reordered)).toEqual(reordered);
    expect(() => validateCanonicalDraftBody(rich)).not.toThrow();
});

test('canonical validation rejects extra fields, default omission, marks ordering and unsafe links', () => {
    const paragraph = (inline: unknown) => ({ type: 'doc', content: [{ type: 'paragraph', content: [inline] }] });
    for (const invalid of [
        { type: 'doc', content: [] }, { type: 'doc', content: [{ type: 'script', content: [] }] }, { ...empty, extra: true }, { type: 'doc', content: [{ type: 'paragraph', attrs: {}, content: [] }] },
        paragraph({ type: 'text', text: '', marks: [] }), paragraph({ type: 'text', text: 'x', marks: [] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'italic' }, { type: 'bold' }] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'bold' }, { type: 'bold' }] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'bold', attrs: {} }] }),
        paragraph({ type: 'hardBreak', content: [] }), paragraph({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'https://example.test' } }] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { ...link, href: 'javascript:alert(1)' } }] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { ...link, href: 'https://user:secret@example.test' } }] }),
        paragraph({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { ...link, target: '_self' } }] }),
        { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [] }] },
        { type: 'doc', content: [{ type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [] }] }] }] },
        paragraph({ type: 'text', text: '\ud800' }), paragraph({ type: 'text', text: 'null\0byte' }),
        { ...empty, [Symbol('extra')]: true }, Object.assign(Object.create({ inherited: true }), empty),
    ]) expect(() => validateCanonicalDraftBody(invalid)).toThrow();
});

test('canonical input preflight refuses accessors, cycles, excessive native character/node/depth limits', () => {
    let reads = 0; const accessor = { content: empty.content, get type() { reads++; return 'doc'; } };
    expect(() => validateCanonicalDraftBody(accessor)).toThrow(); expect(reads).toBe(0);
    const cycle: { type: string; content: unknown[] } = { type: 'doc', content: [] }; cycle.content.push(cycle);
    expect(() => validateCanonicalDraftBody(cycle)).toThrow();
    const body = (text: string): DraftBody => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
    expect(projection(body('x'.repeat(100_000)))).toEqual(body('x'.repeat(100_000)));
    expect(() => validateCanonicalDraftBody(body('x'.repeat(100_001)))).toThrow();
    expect(() => validateCanonicalDraftBody({ type: 'doc', content: Array.from({ length: 1999 }, () => ({ type: 'paragraph', content: [] })) })).not.toThrow();
    expect(() => validateCanonicalDraftBody({ type: 'doc', content: Array.from({ length: 2000 }, () => ({ type: 'paragraph', content: [] })) })).toThrow();
    const list = (levels: number): unknown => ({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }, ...(levels > 1 ? [list(levels - 1)] : [])] }] });
    expect(() => validateCanonicalDraftBody({ type: 'doc', content: [list(5)] })).not.toThrow();
    expect(() => validateCanonicalDraftBody({ type: 'doc', content: [list(6)] })).toThrow();
});


test('canonical body conversion copies nested marks and enforces the JSON budget independently of prose limits', () => {
    const input = structuredClone(rich), fragment = draftBodyToNative(input), doc = new Y.Doc();
    try {
        doc.getMap('fixture').set('body', fragment);
        const original = materializeDraftBody(fragment);
        const paragraph = input.content[2];
        if (paragraph?.type !== 'paragraph' || paragraph.content[0]?.type !== 'text') throw Error('Expected rich paragraph');
        const mark = paragraph.content[0].marks?.find(mark => mark.type === 'link');
        if (mark?.type !== 'link') throw Error('Expected safe link');
        mark.attrs.href = 'https://example.test/changed';
        paragraph.content[0].text = 'Changed caller text';
        expect(materializeDraftBody(fragment)).toEqual(original);
    } finally { doc.destroy(); }
    const oversized = { type: 'doc', content: [{ type: 'paragraph', content: Array.from({ length: 1000 }, (_, index) => ({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { ...link, href: `https://example.test/${index}/` + 'a'.repeat(1100) } }] })) }] };
    expect(new TextEncoder().encode(JSON.stringify(oversized)).byteLength).toBeGreaterThan(DRAFT_MAX_CANONICAL_BYTES);
    expect(() => validateCanonicalDraftBody(oversized)).toThrow();
});
