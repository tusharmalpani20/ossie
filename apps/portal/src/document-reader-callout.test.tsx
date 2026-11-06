import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildBlankDraft, createId, type DocumentDraft, type DraftBody } from '@ossie/shared';
import { DocumentReader } from './DocumentReader';

const body: DraftBody = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Keep the original source.', marks: [{ type: 'bold' }] }] }] };

test.each(['draft-preview', 'publication', 'public-link'] as const)(
    'reader %s shows every callout in page-flow cards without repeated type headings', context => {
        const draft = buildBlankDraft('document', 'Callout guide', '').canonical as DocumentDraft;
        draft.sections[0]!.blocks = ['tip', 'alert'].flatMap(type => [body, { type: 'doc', content: [] } as DraftBody].map(content => ({
            id: createId(), type: type as 'tip' | 'alert', body: content,
        })));
        const before = JSON.stringify(draft);
        const html = renderToStaticMarkup(<DocumentReader draft={draft} context={context}
            mediaUrl={id => `/media/${id}`} onMediaFailure={async () => false} />);
        const articles = [...html.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)].map(match => match[0]);
        expect(articles).toHaveLength(4);
        for (const [index, article] of articles.entries()) {
            const label = index < 2 ? 'Tip' : 'Alert';
            expect(article).toContain(`role="img" aria-label="${label}"`);
            expect(article).not.toContain('document-callout-label');
            expect(article).not.toContain('<h3');
            expect(article).not.toContain('role="alert"');
            if (index % 2 === 0) expect(article).toContain('<strong>Keep the original source.</strong>');
        }
        expect(html).toContain('aria-label="Contents"');
        expect(html).not.toContain('document-reader-scroll');
        expect(html).not.toContain('document-reader-slide');
        expect(html).not.toContain('Reading mode');
        expect(html).not.toContain('Step 1 of');
        expect(html).not.toContain('document-reader-navigation');
        expect(JSON.stringify(draft)).toBe(before);
    });
