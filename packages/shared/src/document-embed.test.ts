import { expect, test } from 'bun:test';
import { defaultDocumentEmbedConfig, documentEmbedSnippet, documentEmbedUrl, documentPreviewPath, parseDocumentPreviewPath, validateDocumentEmbedConfig } from './document-embed';

const path = { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'original-link' };
const scope = { contentId: '01M42KX1W0NAFZ9ESV645KZS2X', linkId: '01M42KX1YAJFA2YDJ5KA94KB7Y' };

test('embed configuration validates integer bounds and safe accessible titles without rewriting proposals', () => {
  const config = defaultDocumentEmbedConfig(' Research guide ');
  expect(config).toEqual({ sizing: 'responsive', width: 960, height: 540, title: ' Research guide ', chrome: 'current' });
  expect(validateDocumentEmbedConfig(config)).toEqual(config);
  for (const changed of [
    { width: 319 }, { width: 4097 }, { width: 320.5 }, { width: NaN }, { width: '960' },
    { height: 239 }, { height: 4097 }, { height: Infinity }, { title: '' }, { title: '  ' },
    { title: 'x'.repeat(256) }, { title: 'Guide\ncontent' }, { title: 'Guide\u007f' }, { title: 'Guide\u0085' },
    { chrome: 'purple' }, { sizing: 'auto' }, { extra: true },
  ]) expect(validateDocumentEmbedConfig({ ...config, ...changed })).toBeNull();
  for (const value of [null, [], Object.create(config)]) expect(validateDocumentEmbedConfig(value)).toBeNull();
  expect(validateDocumentEmbedConfig({ ...config, width: 320, height: 240, sizing: 'fixed', chrome: 'light', title: 'x'.repeat(255) })).not.toBeNull();
  expect(validateDocumentEmbedConfig({ ...config, width: 4096, height: 4096, chrome: 'dark' })).not.toBeNull();
});

test('public embed URL uses only the validated origin and frozen Link path, with presentation-only options', () => {
  expect(documentEmbedUrl('https://reader.example/', path, 'current')).toBe('https://reader.example/original-org/original-project/share/original-link?embed=1&chrome=current');
  expect(documentEmbedUrl('http://localhost:4000', path, 'dark')).toEndWith('?embed=1&chrome=dark');
  for (const base of ['javascript:alert(1)', 'https://user:pass@reader.example', 'https://reader.example/extra', 'https://reader.example?preview=1', 'https://reader.example/#hash', '//reader.example', ' https://reader.example'])
    expect(() => documentEmbedUrl(base, path, 'current')).toThrow();
  expect(() => documentEmbedUrl('https://reader.example', { ...path, linkSlug: 'link?preview=1' }, 'current')).toThrow();
  expect(() => documentEmbedUrl('https://reader.example', path, 'wrong' as never)).toThrow();
});

test('iframe snippet escapes text and query attributes and applies responsive or explicit fixed dimensions', () => {
  const config = defaultDocumentEmbedConfig('Guide "one" & <script>\'');
  expect(documentEmbedSnippet('https://reader.example', path, config)).toBe('<iframe src="https://reader.example/original-org/original-project/share/original-link?embed=1&amp;chrome=current" title="Guide &quot;one&quot; &amp; &lt;script&gt;&#39;" style="width:100%;height:auto;aspect-ratio:16 / 9;min-height:240px;border:0;" loading="lazy" referrerpolicy="no-referrer"></iframe>');
  expect(documentEmbedSnippet('https://reader.example', path, { ...config, sizing: 'fixed', width: 320, height: 240, chrome: 'light' })).toContain('width="320" height="240" style="border:0;"');
  expect(() => documentEmbedSnippet('https://reader.example', path, { ...config, width: 0 })).toThrow();
});

test('only the exact uppercase canonical ULID preview shell path receives private viewer classification', () => {
  const expected = `/_preview/documents/${scope.contentId}/links/${scope.linkId}`;
  expect(documentPreviewPath(scope)).toBe(expected);
  expect(parseDocumentPreviewPath(expected)).toEqual(scope);
  for (const pathname of [expected + '/', expected + '\n', expected + '?embed=1', expected + '/editor', expected.toLowerCase(), expected.replace('01M', '81M'), expected.replace(scope.linkId, encodeURIComponent('/' + scope.linkId)), '/_preview/documents/no/links/no', '/api' + expected]) expect(parseDocumentPreviewPath(pathname)).toBeNull();
  expect(() => documentPreviewPath({ ...scope, linkId: '../other' })).toThrow();
  expect(() => documentPreviewPath({ ...scope, linkId: scope.linkId + '\n' })).toThrow();
});
