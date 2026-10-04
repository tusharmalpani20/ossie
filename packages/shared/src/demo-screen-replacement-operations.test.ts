import { expect, test } from 'bun:test';
import { canonicalDemoScreenReplacementProposal, type DemoScreenReplacementProposal } from './demo-screen-replacement-operations';
const contentId = '01M421QBQQSW8TNHJK51TNNJA2';
const screenId = '01M421QBQCFZC0PDHZQWDZHSK6';
const assetId = '01M40MZH6J75D8Q8MJR9F9DY8F';
const digest = 'a'.repeat(64);
const uuid = 'A2124441-2C2D-4354-84B4-D3D072D7C438';
function original(): DemoScreenReplacementProposal & { contentId: string } {
    return { contentId, generation: 2, action: 'replace', screenId, expectedScreenDigest: digest,
        replacement: { assetId, altText: '  Portrait 🐙\nSecond line  ', keepGuides: true },
        expectedRevision: 18, sourceOperationId: null, expectedOperationId: null };
}
test('canonical original fixes exact field order and preserves literal reviewed Unicode description', () => {
    const expected = `{"contentId":"${contentId}","generation":2,"action":"replace","screenId":"${screenId}","expectedScreenDigest":"${digest}","replacement":{"assetId":"${assetId}","altText":"  Portrait 🐙\\nSecond line  ","keepGuides":true},"expectedRevision":18,"sourceOperationId":null,"expectedOperationId":null}`;
    expect(canonicalDemoScreenReplacementProposal(original())).toBe(expected);
    const p = original();
    const reordered = Object.fromEntries(Object.entries(p).reverse());
    reordered.replacement = { keepGuides: true, altText: p.replacement!.altText, assetId };
    expect(canonicalDemoScreenReplacementProposal(reordered as typeof p)).toBe(expected);
    expect(JSON.parse(canonicalDemoScreenReplacementProposal({ ...p, replacement: { ...p.replacement!, keepGuides: false } })).replacement.keepGuides).toBe(false);
});
test('inverse canonicalization requires null replacement/revision and normalizes actor UUID references', () => {
    for (const action of ['undo', 'redo'] as const) {
        const p = { ...original(), action, replacement: null, expectedRevision: null, sourceOperationId: uuid, expectedOperationId: uuid };
        expect(canonicalDemoScreenReplacementProposal(p)).toBe(`{"contentId":"${contentId}","generation":2,"action":"${action}","screenId":"${screenId}","expectedScreenDigest":"${digest}","replacement":null,"expectedRevision":null,"sourceOperationId":"${uuid.toLowerCase()}","expectedOperationId":"${uuid.toLowerCase()}"}`);
    }
});
test('original rejects extra/missing fields, malformed identities, nonfinite values and invalid reviewed alt', () => {
    const p = original();
    const missing = { ...p } as Record<string, unknown>; delete missing.expectedOperationId;
    const nestedMissing = ['assetId', 'altText', 'keepGuides'].map(key => {
        const value = { ...p.replacement! } as Record<string, unknown>;
        delete value[key];
        return { ...p, replacement: value };
    });
    const cases: unknown[] = [null, [], { ...p, unknown: true }, missing,
        { ...p, contentId: 'bad' }, { ...p, screenId: null }, { ...p, screenId: 'bad' },
        ...[0, 1e9 + 1, 1.5, Infinity, NaN, '2'].map(generation => ({ ...p, generation })),
        ...[null, 0, -1, 1.5, Infinity, NaN, '18'].map(expectedRevision => ({ ...p, expectedRevision })),
        ...['A'.repeat(64), 'a'.repeat(63), 1, null].map(expectedScreenDigest => ({ ...p, expectedScreenDigest })),
        { ...p, action: 'create' }, { ...p, sourceOperationId: uuid }, { ...p, expectedOperationId: uuid },
        { ...p, replacement: null }, { ...p, replacement: [] }, ...nestedMissing,
        { ...p, replacement: { ...p.replacement, width: 360 } },
        { ...p, replacement: { ...p.replacement, assetId: 'bad' } },
        { ...p, replacement: { ...p.replacement, keepGuides: 1 } },
        ...['', '  \n ', '\ud800', '\udc00', 'a\0b', 'x'.repeat(1001), null, 1].map(altText => ({ ...p, replacement: { ...p.replacement, altText } }))];
    for (const value of cases) expect(() => canonicalDemoScreenReplacementProposal(value as typeof p)).toThrow();
});
test('inverse rejects replacement data, nonnull revision and malformed or missing UUID references', () => {
    const p = { ...original(), action: 'undo' as const, replacement: null, expectedRevision: null, sourceOperationId: uuid, expectedOperationId: uuid };
    for (const value of [{ ...p, replacement: original().replacement }, { ...p, expectedRevision: 18 },
        ...[null, '', 'not-a-uuid', 1].map(sourceOperationId => ({ ...p, sourceOperationId })),
        ...[null, '', 'not-a-uuid', 1].map(expectedOperationId => ({ ...p, expectedOperationId }))]) {
        expect(() => canonicalDemoScreenReplacementProposal(value as typeof p)).toThrow();
    }
});
