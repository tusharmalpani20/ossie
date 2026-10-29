import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, createId, type DocumentDraft } from '@ossie/shared';
import { DocumentReader } from './DocumentReader';

function fixture(source: string | null): DocumentDraft {
    const draft = buildCaptureDraft('document', 'Source contract', '', [{
        assetId: createId(), width: 800, height: 600, instruction: 'Read the source',
        altText: 'Synthetic page', sourceUrl: null, click: { x: .2, y: .3 },
    }]).canonical;
    if (draft.kind !== 'document') throw Error('Expected Document');
    const step = draft.sections[0]!.blocks[0]!;
    if (step.type !== 'step') throw Error('Expected Step');
    step.sourceUrl = source;
    return draft;
}
function render(draft: DocumentDraft, context: 'draft-preview' | 'publication' | 'public-link') {
    return renderToStaticMarkup(<DocumentReader draft={draft} context={context}
        mediaUrl={id => `/media/${id}`} onMediaFailure={async () => false} />);
}

test.each(['draft-preview', 'publication', 'public-link'] as const)(
    'reader %s preserves accepted literal source URLs without changing the snapshot', context => {
        for (const source of ['https://example.test/source', '  https://example.test/source  ', 'https://example.test/a path']) {
            const draft = fixture(source), before = JSON.stringify(draft);
            const html = render(draft, context);
            expect(html).toContain(`<a href="${source}" target="_blank" rel="noopener noreferrer nofollow">`);
            expect(html).toContain(`Open captured source: ${source}`);
            expect(JSON.stringify(draft)).toBe(before);
        }
    });

test.each(['draft-preview', 'publication', 'public-link'] as const)(
    'reader %s refuses unexpected source values outside the source contract', context => {
        for (const source of [null, '', 'javascript:alert(1)', 'https://user:secret@example.test/source',
            'https://example.test/source?private=value', 'https://example.test/source#fragment', 'https://example.test/' + 'x'.repeat(2048)]) {
            expect(render(fixture(source), context)).not.toContain('class="document-reader-source"');
        }
    });

test.each(['draft-preview', 'publication', 'public-link'] as const)(
    'reader %s distinguishes an intentional text-only Step from expected media', context => {
        const draft = fixture('https://example.test/source'), step = draft.sections[0]!.blocks[0]!;
        if (step.type !== 'step') throw Error('Expected Step');
        step.assetId = null;
        step.body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read and confirm these settings.' }] }] };
        const before = JSON.stringify(draft), html = render(draft, context);
        expect(html).toContain('Read and confirm these settings.');
        expect(html).toContain('Open captured source: https://example.test/source');
        if (context === 'public-link') expect(html).not.toContain('This Step has no screenshot.');
        else expect(html).toContain('This Step has no screenshot.');
        expect(html).not.toContain('Loading screenshot…');
        expect(html).not.toContain('Zoom screenshot:');
        expect(JSON.stringify(draft)).toBe(before);
    });

test('public expected screenshot retains its image, alternative, loading and zoom controls', () => {
    const draft = fixture(null), step = draft.sections[0]!.blocks[0]!;
    if (step.type !== 'step') throw Error('Expected Step');
    const html = render(draft, 'public-link');
    expect(html).toContain(`/media/${step.assetId}?readerRetry=0`);
    expect(html).toContain('alt="Synthetic page"');
    expect(html).toContain('Loading screenshot…');
    expect(html).toContain('Zoom screenshot:');
    expect(html).not.toContain('This Step has no screenshot.');
});
