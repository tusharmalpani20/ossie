import { expect, test } from 'bun:test';
import { canonicalDocumentExportProposal, documentExportFilename, documentExportThemes, validateDocumentExportProposal, type DocumentExportProposal } from './document-export';

const publicationId = '01M42KX1YAJFA2YDJ5KA94KB7Y';
const options = { includeContents: true, includeSourceLinks: false, includeCaptions: true, themeColors: true };
const publication: DocumentExportProposal = { source: { kind: 'publication', publicationId }, format: 'html', publicationTheme: 'ossie-pop', options };
const draft: DocumentExportProposal = { ...publication, source: { kind: 'draft', generation: 1, revision: 42, draftDigest: 'a'.repeat(64) } };

test('export accepts exact retained Publication or saved Draft proposals and known themes without rewriting', () => {
  expect(validateDocumentExportProposal(publication)).toEqual(publication);
  expect(validateDocumentExportProposal(draft)).toEqual(draft);
  for (const publicationTheme of documentExportThemes) expect(validateDocumentExportProposal({ ...publication, publicationTheme })).not.toBeNull();
  expect(validateDocumentExportProposal({ ...draft, source: { ...draft.source, generation: Number.MAX_SAFE_INTEGER, revision: Number.MAX_SAFE_INTEGER } })).not.toBeNull();
});

test('export rejects foreign keys, invalid source fences and nonboolean options', () => {
  for (const value of [null, [], Object.create(publication), { ...publication, format: 'pdf' }, { ...publication, publicationTheme: 'custom' },
    { ...publication, extra: 1 }, { ...publication, source: { ...publication.source, revision: 1 } },
    { ...publication, source: { kind: 'publication', publicationId: publicationId.toLowerCase() } },
    { ...publication, source: { kind: 'publication', publicationId: '8' + publicationId.slice(1) } },
    { ...publication, source: { kind: 'publication', publicationId: publicationId + '\n' } },
    { ...publication, source: { kind: 'link', publicationId } },
    { ...publication, options: { ...options, includeCaptions: 'true' } }, { ...publication, options: { ...options, extra: false } },
    { ...publication, options: { includeContents: true, includeSourceLinks: true, includeCaptions: true } },
  ]) expect(validateDocumentExportProposal(value)).toBeNull();
  for (const change of [{ generation: 0 }, { revision: -1 }, { revision: 1.5 }, { generation: NaN }, { revision: Infinity },
    { generation: Number.MAX_SAFE_INTEGER + 1 }, { draftDigest: 'A'.repeat(64) }, { draftDigest: 'a'.repeat(63) }, { draftDigest: 'g'.repeat(64) }, { extra: 1 }])
    expect(validateDocumentExportProposal({ ...draft, source: { ...draft.source, ...change } })).toBeNull();
});

test('canonical export proposal has stable validated key order for exact request identity', () => {
  expect(canonicalDocumentExportProposal(publication)).toBe(`{"source":{"kind":"publication","publicationId":"${publicationId}"},"format":"html","publicationTheme":"ossie-pop","options":{"includeContents":true,"includeSourceLinks":false,"includeCaptions":true,"themeColors":true}}`);
  expect(canonicalDocumentExportProposal({ options, publicationTheme: 'ossie-pop', format: 'html', source: { publicationId, kind: 'publication' } })).toBe(canonicalDocumentExportProposal(publication));
  expect(() => canonicalDocumentExportProposal({ ...publication, format: 'pdf' } as never)).toThrow();
});

test('download names are bounded ASCII filenames and visibly identify unpublished Draft output', () => {
  expect(documentExportFilename('Research Guide', publication.source)).toBe('research-guide-html.zip');
  expect(documentExportFilename('Research Guide', draft.source)).toBe('research-guide-unpublished-draft-html.zip');
  expect(documentExportFilename('Café résumé', publication.source)).toBe('cafe-resume-html.zip');
  expect(documentExportFilename('🦑 文档', draft.source)).toBe('document-unpublished-draft-html.zip');
  for (const title of ['../../secret\r\nHeader: test', 'A'.repeat(1000), '\0\n', ' ', 'Résumé / \\ ": <>?*']) {
    const result = documentExportFilename(title, draft.source);
    expect(result.length).toBeLessThan(100);
    expect(result).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-unpublished-draft-html\.zip$/);
  }
  expect(() => documentExportFilename('Guide', { kind: 'link' } as never)).toThrow();
});

test('Markdown is a distinct validated canonical format with bounded clearly labeled filenames', () => {
  const markdown: DocumentExportProposal = { ...draft, format: 'markdown' };
  expect(validateDocumentExportProposal(markdown)).toEqual(markdown);
  expect(canonicalDocumentExportProposal(markdown)).toContain('"format":"markdown"');
  expect(documentExportFilename('Research Guide', publication.source, 'markdown')).toBe('research-guide-markdown.zip');
  expect(documentExportFilename('Research Guide', draft.source, 'markdown')).toBe('research-guide-unpublished-draft-markdown.zip');
  expect(documentExportFilename('x'.repeat(1000), draft.source, 'markdown').length).toBeLessThan(100);
  expect(() => documentExportFilename('Guide', draft.source, 'pdf' as never)).toThrow();
  expect(validateDocumentExportProposal({ ...markdown, format: 'Markdown' })).toBeNull();
});
