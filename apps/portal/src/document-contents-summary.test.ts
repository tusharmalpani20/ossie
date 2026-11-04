import { expect, test } from 'bun:test';
import type { DocumentBlock } from '@ossie/shared';
import { documentContentsBlockLabel } from './document-contents-summary';

const text = (source: string, type: 'text' | 'tip' | 'alert' = 'text'): DocumentBlock => ({
  id: 'block', type, body: { type: 'doc', content: [{ type: 'markdown', text: source }] },
});

test('Contents uses authored headings and opening text instead of generic block types', () => {
  expect(documentContentsBlockLabel(text('# Getting **started**\n\nInstructions'), 1)).toBe('Getting started');
  expect(documentContentsBlockLabel(text('## Helpful tip', 'tip'), 2)).toBe('Helpful tip');
  expect(documentContentsBlockLabel(text('Check the `project` before continuing.', 'alert'), 3)).toBe('Check the project before continuing.');
  expect(documentContentsBlockLabel(text('[Read the guide](https://example.com)'), 4)).toBe('Read the guide');
});

test('empty and long bodies remain distinguishable and bounded in Contents', () => {
  expect(documentContentsBlockLabel(text(''), 5)).toBe('Empty text 5');
  expect(documentContentsBlockLabel(text(''), 6)).toBe('Empty text 6');
  expect(documentContentsBlockLabel(text('word '.repeat(100)), 1).length).toBeLessThanOrEqual(80);
  expect(documentContentsBlockLabel(text('```\nconst ready = true;\n```'), 1)).toBe('const ready = true;');
});
