import { expect, test } from 'bun:test';
import { constrainTextNoteSize } from './demo-text-note-size';

test('short notes can shrink to their measured content instead of a fixed caption size', () => {
  const rect = { x: .2, y: .3, width: .01, height: .01 };
  const next = constrainTextNoteSize(rect, { width: 600, height: 400 }, { width: 72, height: 40 });
  expect(next).toEqual({ ...rect, width: .12, height: .1 });
  expect(rect.width).toBe(.01);
  expect(constrainTextNoteSize(rect, { width: 600, height: 400 })).toBe(rect);
});

test('wrapping content sets the height limit without forcing larger authored rectangles to shrink', () => {
  const rect = { x: .2, y: .3, width: .3, height: .02 };
  expect(constrainTextNoteSize(rect, { width: 600, height: 400 }, { width: 60, height: 96 })).toEqual({ ...rect, height: .24 });
  const larger = { ...rect, height: .5 };
  expect(constrainTextNoteSize(larger, { width: 600, height: 400 }, { width: 60, height: 96 })).toEqual(larger);
});

test('content minimums respect the source edges and unavailable geometry', () => {
  const rect = { x: .9, y: .95, width: .01, height: .01 };
  const next = constrainTextNoteSize(rect, { width: 100, height: 80 }, { width: 72, height: 40 });
  expect(next.x + next.width).toBeCloseTo(1);
  expect(next.y + next.height).toBeCloseTo(1);
  expect(constrainTextNoteSize(rect, null, { width: 72, height: 40 })).toBe(rect);
});

test('moving a saved note preserves its authored dimensions even when its caption needs more display space', () => {
  const before = { x: .6, y: .2, width: .3, height: .25 };
  const moved = { ...before, x: .61 };
  expect(constrainTextNoteSize(moved, { width: 600, height: 400 }, { width: 220, height: 180 }, before)).toBe(moved);
  expect(constrainTextNoteSize({ ...moved, width: .2 }, { width: 600, height: 400 }, { width: 220, height: 180 }, before))
    .toEqual({ ...moved, width: 220 / 600, height: .45 });
});
