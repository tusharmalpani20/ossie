import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildBlankDraft, createId, type DocumentDraft, type DraftBody } from '@ossie/shared';
import { DocumentReader } from './DocumentReader';

const body: DraftBody = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Keep the original source.', marks: [{ type: 'bold' }] }] }] };

test.each(['publication', 'public-link'] as const)(
    'reader %s uses each inner callout label as its single navigable heading', context => {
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
            expect(article.match(/<h3\b/g)).toHaveLength(1);
            expect(article).toContain('<h3 tabindex="-1" class="document-callout-label">');
            expect(article.match(new RegExp(`>${label}<`, 'g'))).toHaveLength(1);
            expect(article).toContain('<svg');
            expect(article).toContain('aria-hidden="true"');
            expect(article).not.toContain('role="alert"');
            if (index % 2 === 0) expect(article).toContain('<strong>Keep the original source.</strong>');
        }
        expect(html).toContain('aria-label="Document Contents"');
        expect(html).toContain('<span>Tip</span>');
        expect(html).toContain('<span>Alert</span>');
        expect(JSON.stringify(draft)).toBe(before);
    });


test('Draft preview uses callout icons without repeated type headings or Step-only progress', () => {
    const draft = buildBlankDraft('document', 'Preview guide', '').canonical as DocumentDraft;
    draft.sections[0]!.blocks = ['tip', 'alert'].map(type => ({ id: createId(), type: type as 'tip' | 'alert', body }));
    const html = renderToStaticMarkup(<DocumentReader draft={draft} context="draft-preview"
        mediaUrl={id => `/authorized-preview/${id}`} onMediaFailure={async () => false} />);
    expect(html).toContain('aria-label="Tip"');
    expect(html).toContain('aria-label="Alert"');
    expect(html).not.toContain('document-callout-label');
    expect(html).not.toContain('document-reader-scroll');
    expect(html).not.toContain('Step 1 of');
    expect(html).toContain('aria-label="Contents"');
    expect(html.match(/<strong>Keep the original source.<\/strong>/g)).toHaveLength(2);
});
