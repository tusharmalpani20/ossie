import { describe, expect, test } from "bun:test";
import { displayedImageBounds, pointFromPointer, dragGuidePoint, moveGuidePoint, parseGuidePercent } from "./demo-guide-position";

describe("Guide position in displayed source bounds", () => {
  test("landscape contain excludes vertical letterboxing", () => {
    const bounds = displayedImageBounds({ left: 20, top: 30, width: 400, height: 400 }, 800, 400);
    expect(bounds).toEqual({ left: 20, top: 130, width: 400, height: 200 });
    expect(pointFromPointer(bounds, 120, 230)).toEqual({ x: .25, y: .5 });
    expect(pointFromPointer(bounds, -10, 500)).toEqual({ x: 0, y: 1 });
  });
  test("portrait contain excludes horizontal letterboxing and ignores viewport scale", () => {
    const bounds = displayedImageBounds({ left: 100, top: 10, width: 300, height: 400 }, 360, 720);
    expect(bounds).toEqual({ left: 150, top: 10, width: 200, height: 400 });
    expect(pointFromPointer(bounds, 250, 210)).toEqual({ x: .5, y: .5 });
    const resized = displayedImageBounds({ left: 0, top: 0, width: 150, height: 200 }, 360, 720);
    expect(pointFromPointer(resized, 75, 100)).toEqual({ x: .5, y: .5 });
  });
  test("zero or unavailable image geometry never creates a point", () => {
    expect(() => displayedImageBounds({ left: 0, top: 0, width: 0, height: 1 }, 640, 360)).toThrow();
    expect(() => displayedImageBounds({ left: 0, top: 0, width: 1, height: 1 }, 0, 360)).toThrow();
    expect(() => pointFromPointer({ left: 0, top: 0, width: 1, height: 1 }, NaN, 0)).toThrow();
  });
  test("drag retains where the marker was grabbed instead of jumping to the pointer", () => {
    const bounds = { left: 20, top: 130, width: 400, height: 200 };
    expect(dragGuidePoint(bounds, { x: .25, y: .5 }, { x: 132, y: 225 }, { x: 172, y: 245 }))
      .toEqual({ x: .35, y: .6 });
    expect(dragGuidePoint(bounds, { x: .25, y: .5 }, { x: 132, y: 225 }, { x: -1000, y: 1000 }))
      .toEqual({ x: 0, y: 1 });
  });
  test("keyboard normal and precise increments share normalized edge clamping", () => {
    expect(moveGuidePoint({ x: .25, y: .5 }, "ArrowRight", false)).toEqual({ x: .26, y: .5 });
    expect(moveGuidePoint({ x: .25, y: .5 }, "ArrowUp", true)).toEqual({ x: .25, y: .499 });
    expect(moveGuidePoint({ x: 0, y: 1 }, "ArrowLeft", false)).toEqual({ x: 0, y: 1 });
    expect(moveGuidePoint({ x: 0, y: 1 }, "ArrowDown", true)).toEqual({ x: 0, y: 1 });
    expect(moveGuidePoint({ x: .2, y: .6 }, "Enter", false)).toBeNull();
  });
  test("numeric fallback accepts exact boundaries and fractions but rejects blank or nonfinite input", () => {
    expect(parseGuidePercent("0")).toBe(0);
    expect(parseGuidePercent("100")).toBe(1);
    expect(parseGuidePercent("25.125")).toBe(.25125);
    for (const value of ["", "   ", "-1", "100.1", "NaN", "Infinity", "25%", "junk"])
      expect(parseGuidePercent(value)).toBeNull();
  });
});
