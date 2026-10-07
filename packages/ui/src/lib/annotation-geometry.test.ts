import { expect, test } from "bun:test";
import { annotationImageMatchesSource } from "./annotation-geometry";

test("original-image stages require exact intrinsic dimensions unless a preview is explicitly supplied", () => {
  const source = { width: 1600, height: 900 };
  expect(annotationImageMatchesSource(source, source)).toBe(true);
  expect(annotationImageMatchesSource(source, { width: 480, height: 270 })).toBe(false);
  expect(annotationImageMatchesSource(source, { width: 1600, height: 901 })).toBe(false);
});

test("checked previews accept fit-inside rounding but reject stretching, enlargement and a different loaded image", () => {
  const source = { width: 1600, height: 900 }, preview = { width: 480, height: 270 };
  expect(annotationImageMatchesSource(source, preview, preview)).toBe(true);
  const rounded = { width: 480, height: 320 };
  expect(annotationImageMatchesSource({ width: 1001, height: 667 }, rounded, rounded)).toBe(true);
  const portrait = { width: 240, height: 360 };
  expect(annotationImageMatchesSource({ width: 667, height: 1001 }, portrait, portrait)).toBe(true);
  expect(annotationImageMatchesSource(source, { width: 480, height: 271 }, preview)).toBe(false);
  for (const incompatible of [{ width: 480, height: 360 }, { width: 480, height: 271 }, { width: 3200, height: 1800 }]) {
    expect(annotationImageMatchesSource(source, incompatible, incompatible)).toBe(false);
  }
});

test("all image dimensions must be positive bounded integers, including original and declared preview metadata", () => {
  const valid = { width: 480, height: 270 };
  for (const width of [0, -1, 0.5, NaN, Infinity, 32769]) {
    const invalid = { width, height: 270 };
    expect(annotationImageMatchesSource(invalid, invalid)).toBe(false);
    expect(annotationImageMatchesSource(valid, invalid, invalid)).toBe(false);
    expect(annotationImageMatchesSource(valid, valid, invalid)).toBe(false);
  }
  expect(annotationImageMatchesSource({ width: 1, height: 1 }, { width: 1, height: 1 })).toBe(true);
  expect(annotationImageMatchesSource({ width: 32768, height: 32768 }, { width: 32768, height: 32768 })).toBe(true);
  expect(annotationImageMatchesSource({ width: 480, height: 0 }, valid, valid)).toBe(false);
});
