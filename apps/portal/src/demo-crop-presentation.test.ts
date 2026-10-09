import { expect, test } from "bun:test";
import { intersectDemoCropRectangle } from "./demo-crop-presentation";

const crop = { x: .25, y: .25, width: .5, height: .5 };
test("Partial rectangle intersection stays in original source coordinates and conserves its inputs", () => {
  const rect = { x: .125, y: .375, width: .25, height: .5 }, before = structuredClone({ rect, crop });
  expect(intersectDemoCropRectangle(rect, crop)).toEqual({ x: .25, y: .375, width: .125, height: .375 });
  expect({ rect, crop }).toEqual(before);
});
test("Crop excludes wholly outside rectangles and edge or corner contact", () => {
  for (const rect of [
    { x: 0, y: 0, width: .125, height: .125 },
    { x: 0, y: .375, width: .25, height: .125 },
    { x: .375, y: .75, width: .125, height: .125 },
    { x: .75, y: .75, width: .125, height: .125 },
  ]) expect(intersectDemoCropRectangle(rect, crop)).toBeNull();
});
test("Full-source presentation returns an owned unchanged rectangle", () => {
  const rect = { x: .125, y: .375, width: .25, height: .5 };
  for (const absent of [undefined, null]) {
    const result = intersectDemoCropRectangle(rect, absent);
    expect(result).toEqual(rect); expect(result).not.toBe(rect);
  }
  expect(intersectDemoCropRectangle(rect, crop)).not.toBe(rect);
});
