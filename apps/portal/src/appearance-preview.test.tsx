import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppearancePresetCards, AppearanceSurfacePreview } from './appearance-preview';
import { AppearanceChoiceSummary } from './appearance-choice-summary';
import { appearancePresetIds, type SavedAppearanceChoice } from '@ossie/shared';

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

for (const preset of appearancePresetIds) test(`the entire preview owns the ${preset} theme, including its surface tabs`, () => {
  const html = renderToStaticMarkup(<AppearanceSurfacePreview scope="internal" choice={{ preset, fontPair: preset }} />);
  const section = html.match(/<section[^>]+>/)?.[0];
  expect(section).toContain(`data-ossie-theme="${preset}"`);
  expect(section).toContain(`data-ossie-font-pair="${preset}"`);
  expect(html).toContain('aria-label="Preview surface"');
});

test('color cards compare palettes using the independently selected fonts', () => {
  const html = renderToStaticMarkup(<AppearancePresetCards scope="internal" choice={{ preset: 'ossie-pop', fontPair: 'atelier' }} current={current} editable disabled={false} onSelect={() => {}} />);
  expect(html.match(/data-ossie-font-pair="atelier"/g)).toHaveLength(6);
});

test('top summary follows the staged theme and fonts while naming the saved baseline', () => {
  const html = renderToStaticMarkup(<AppearanceChoiceSummary scope="internal" saved={current} choice={{ preset: 'confetti', fontPair: 'atelier' }} />);
  expect(html).toContain('data-appearance-state="preview"');
  expect(html).toContain('data-ossie-theme="confetti"');
  expect(html).toContain('data-ossie-font-pair="atelier"');
  expect(html).toContain('Preview · not saved');
  expect(html).toContain('Saved: Ossie Pop');
  expect(html).toContain('Fraunces');
});

test('summary returns to saved styling when no preview is supplied', () => {
  const html = renderToStaticMarkup(<AppearanceChoiceSummary scope="publication" saved={current} />);
  expect(html).toContain('data-appearance-state="saved"');
  expect(html).toContain('data-ossie-theme="ossie-pop"');
  expect(html).toContain('✓ Saved');
  expect(html).not.toContain('Preview · not saved');
});
