import { expect, test } from 'bun:test';
import { documentOrderDropTarget } from './document-order-drop-target';

const viewport = { left: 10, right: 300, top: 0, bottom: 240 };
const ids = ['a', 'b', 'c'];
const rows = [{ id: 'a', top: 12, bottom: 72 }, { id: 'b', top: 96, bottom: 156 }, { id: 'c', top: 180, bottom: 240 }];

test('natural padding gaps resolve continuously to the next visible row', () => {
  expect(documentOrderDropTarget(ids, 'c', rows, viewport, 100, 84)).toEqual({ gap: 1, rowId: 'b', edge: 'before' });
  expect(documentOrderDropTarget(ids, 'a', rows, viewport, 100, 168)).toEqual({ gap: 1, rowId: 'c', edge: 'before' });
  expect(documentOrderDropTarget(ids, 'c', rows, viewport, 100, 0)).toEqual({ gap: 0, rowId: 'a', edge: 'before' });
});

test('partial rows retain global neighbors and provide a visible marker anchor', () => {
  const clipped = [{ id: 'a', top: -100, bottom: -40 }, { id: 'b', top: -20, bottom: 40 }, { id: 'c', top: 64, bottom: 124 }, { id: 'd', top: 148, bottom: 208 }];
  const bounds = { ...viewport, bottom: 110 };
  expect(documentOrderDropTarget(['a', 'b', 'c', 'd'], 'a', clipped, bounds, 100, 0)).toEqual({ gap: 0, rowId: 'b', edge: 'before' });
  expect(documentOrderDropTarget(['a', 'b', 'c', 'd'], 'a', clipped, bounds, 100, 52)).toEqual({ gap: 1, rowId: 'c', edge: 'before' });
  expect(documentOrderDropTarget(['a', 'b', 'c', 'd'], 'a', clipped, bounds, 100, 110)).toEqual({ gap: 2, rowId: 'c', edge: 'after' });
});

test('outside pointers, absent rows and ambiguous topology have no target', () => {
  for (const [x, y] of [[9, 84], [301, 84], [100, -1], [100, 241]]) {
    expect(documentOrderDropTarget(ids, 'a', rows, viewport, x!, y!)).toBeNull();
  }
  expect(documentOrderDropTarget(ids, 'a', [], viewport, 100, 84)).toBeNull();
  expect(documentOrderDropTarget(['a', 'a'], 'a', [{ id: 'a', top: 0, bottom: 60 }], viewport, 100, 30)).toBeNull();
});

test('selected row and singleton boundaries remain explicit no-ops', () => {
  expect(documentOrderDropTarget(ids, 'b', rows, viewport, 100, 100)?.gap).toBe(1);
  expect(documentOrderDropTarget(ids, 'b', rows, viewport, 100, 150)?.gap).toBe(1);
  const only = [{ id: 'one', top: 12, bottom: 72 }];
  expect(documentOrderDropTarget(['one'], 'one', only, viewport, 100, 0)).toEqual({ gap: 0, rowId: 'one', edge: 'before' });
  expect(documentOrderDropTarget(['one'], 'one', only, viewport, 100, 240)).toEqual({ gap: 0, rowId: 'one', edge: 'after' });
});
