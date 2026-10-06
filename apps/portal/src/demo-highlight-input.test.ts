import { expect, test } from 'bun:test';
import type { DemoHighlightSave } from '@ossie/shared';
import { ctaRectPercentages } from './demo-cta-save-input';
import { parseHighlightFields, highlightCharacterCount } from './demo-highlight-input';
const base: DemoHighlightSave = { title: '  Website redesign  ', tooltip: 'First line\nSecond line', rect: {x: .123456789, y: .2, width: .3, height: .1}, style: 'outline', intensity: 'medium', color: 'highlight' };
test('Highlight form preserves literal text and untouched source precision, counting Unicode scalars', () => {
  const value = {...base, title: '😀'.repeat(1000), tooltip: '😀'.repeat(4000)};
  expect(highlightCharacterCount(value.title)).toBe(1000);
  expect(parseHighlightFields(value, ctaRectPercentages(value.rect)).value).toEqual(value);
  expect(parseHighlightFields(base, ctaRectPercentages(base.rect)).value).toEqual(base);
});
test('Highlight form keeps invalid geometry and labels local with named errors', () => {
  const invalid = parseHighlightFields({...base,title:' ',tooltip:'text\0'}, {...ctaRectPercentages(base.rect), width:'99'});
  expect(invalid.value).toBeNull();
  expect(Object.keys(invalid.errors).sort()).toEqual(['title','tooltip','width']);
  for (const title of ['😀'.repeat(1001), '\ud800', '\udc00']) expect(parseHighlightFields({...base,title}, ctaRectPercentages(base.rect)).errors.title).toBeTruthy();
  expect(parseHighlightFields({...base,tooltip:'😀'.repeat(4001)}, ctaRectPercentages(base.rect)).errors.tooltip).toBeTruthy();
});
