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
