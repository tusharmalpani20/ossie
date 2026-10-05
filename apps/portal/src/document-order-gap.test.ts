import { expect, test } from 'bun:test';
import { documentOrderGapForRow } from './document-order-gap';

test('direct ordering maps visible row edges to gaps after excluding the selected unit', () => {
  const ids = ['a', 'b', 'c', 'd'];
  expect(documentOrderGapForRow(ids, 'b', 'a', 'before')).toBe(0);
  expect(documentOrderGapForRow(ids, 'b', 'a', 'after')).toBe(1);
  expect(documentOrderGapForRow(ids, 'b', 'c', 'before')).toBe(1);
  expect(documentOrderGapForRow(ids, 'b', 'c', 'after')).toBe(2);
  expect(documentOrderGapForRow(ids, 'b', 'd', 'after')).toBe(3);
  expect(documentOrderGapForRow(ids, 'b', 'b', 'after')).toBe(1);
  expect(documentOrderGapForRow(['b'], 'b', 'b', 'before')).toBe(0);
  expect(documentOrderGapForRow(['a', 'b', 'c'], 'a', 'c', 'after')).toBe(2);
  expect(documentOrderGapForRow(['a', 'b', 'c'], 'c', 'a', 'before')).toBe(0);
});
test('unavailable or ambiguous rows never select a destination', () => {
  expect(documentOrderGapForRow(['a', 'b'], 'missing', 'a', 'after')).toBeNull();
  expect(documentOrderGapForRow(['a', 'b'], 'a', 'missing', 'after')).toBeNull();
  expect(documentOrderGapForRow(['a', 'a'], 'a', 'a', 'after')).toBeNull();
  expect(documentOrderGapForRow([], 'a', 'a', 'before')).toBeNull();
});
