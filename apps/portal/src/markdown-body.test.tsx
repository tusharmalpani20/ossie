import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownBody } from './MarkdownBody';

test('Markdown keeps safe outbound links and keyboard-readable tables', () => {
  const html = renderToStaticMarkup(<MarkdownBody source={'# Instructions\n\n[Source](https://example.test/source)\n\n| Action | Result |\n| --- | --- |\n| Review | Confirmed |'} />);
  expect(html).toContain('<h1>Instructions</h1>');
  expect(html).toContain('<a href="https://example.test/source" target="_blank" rel="noopener noreferrer nofollow">Source</a>');
  expect(html).toContain('tabindex="0" role="region" aria-label="Table"');
  expect(html).toContain('<td>Confirmed</td>');
});

test('Markdown cannot execute raw HTML or unsafe links and does not fetch authored images', () => {
  const html = renderToStaticMarkup(<MarkdownBody source={'[Unsafe](javascript:alert(1))\n\n![Image description](https://example.test/private-image.png)\n\n<script>alert(1)</script>\n\n<img src="https://example.test/raw.png" onerror="alert(1)">'} />);
  expect(html).toContain('<span>Unsafe</span>');
  expect(html).toContain('<span>Image description</span>');
  expect(html).not.toContain('<a ');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('https://example.test/');
});
