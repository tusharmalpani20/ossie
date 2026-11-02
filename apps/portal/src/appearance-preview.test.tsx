import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppearancePresetCards, AppearanceSurfacePreview } from './appearance-preview';
import type { SavedAppearanceChoice } from '@ossie/shared';

const current: SavedAppearanceChoice = { preset: 'ossie-pop', fontPair: 'ossie-pop', savedAt: '2026-11-02T00:00:00Z', savedBy: null };

test('trying a preset keeps the saved preset identified with exactly one selection', () => {
  const html = renderToStaticMarkup(<AppearancePresetCards scope="internal" choice={{ preset: 'confetti', fontPair: 'confetti' }} current={current} editable disabled={false} onSelect={() => {}} />);
  expect(html).toContain('aria-label="Ossie Pop, current preset"');
  expect(html).toContain('aria-label="Confetti Club, preview"');
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toContain('✓ Trying');
});

test('a font-only preview is not marked as a saved choice', () => {
  const html = renderToStaticMarkup(<AppearancePresetCards scope="internal" choice={{ preset: 'ossie-pop', fontPair: 'atelier' }} current={current} editable disabled={false} onSelect={() => {}} />);
  expect(html).toContain('Font preview');
  expect(html).toContain('✓ Trying');
  expect(html).not.toContain('✓ Saved');
});

test('publication preview remains a clearly labeled local sample', () => {
  const html = renderToStaticMarkup(<AppearanceSurfacePreview scope="publication" choice={{ preset: 'midnight-signal', fontPair: 'midnight-signal' }} />);
  expect(html).toContain('aria-label="Publication sample preview"');
  expect(html).toContain('Interactive sample');
  expect(html).toContain('data-ossie-theme="midnight-signal"');
  expect(html).toContain('Public reader');
});
