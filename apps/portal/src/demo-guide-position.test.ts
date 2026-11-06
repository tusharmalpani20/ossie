import { describe, expect, test } from "bun:test";
import { displayedImageBounds, pointFromPointer, dragGuidePoint, moveGuidePoint, parseGuidePercent, projectGuidePoint, formatGuidePercent } from "./demo-guide-position";

describe("Guide position in displayed source bounds", () => {
  test("source-to-viewport projection retains full-source identity and literal outside points", () => {
    const point = { x: .125, y: .875 };
    expect(projectGuidePoint(point)).toEqual(point);
    expect(projectGuidePoint(point, { x: .25, y: .25, width: .5, height: .5 }))
      .toEqual({ x: -.25, y: 1.25 });
    expect(point).toEqual({ x: .125, y: .875 });
  });
  test("source point projection maps crop edges and center without moving the stored target", () => {
    const crop = { x: .125, y: .25, width: .5, height: .5 };
    expect(projectGuidePoint({ x: .125, y: .25 }, crop)).toEqual({ x: 0, y: 0 });
    expect(projectGuidePoint({ x: .625, y: .75 }, crop)).toEqual({ x: 1, y: 1 });
    expect(projectGuidePoint({ x: .375, y: .5 }, crop)).toEqual({ x: .5, y: .5 });
  });
  test("displayed crop point and pointer inverse retain the source target across resize and scroll", () => {
    const crop = { x: .25, y: .2, width: .5, height: .4 }, source = { x: .6, y: .45 };
    const projected = projectGuidePoint(source, crop);
    expect(projected.x).toBeCloseTo(.7, 12);
    expect(projected.y).toBeCloseTo(.625, 12);
    for (const bounds of [{ left: -80, top: 30, width: 400, height: 180 },
      { left: 20, top: -100, width: 200, height: 90 }]) {
      const result = pointFromPointer(bounds, bounds.left + projected.x * bounds.width,
        bounds.top + projected.y * bounds.height, crop);
      expect(result.x).toBeCloseTo(source.x, 12);
      expect(result.y).toBeCloseTo(source.y, 12);
    }
  });
  test("invalid source and unpreviewable projection never return display coordinates", () => {
    for (const point of [{ x: NaN, y: .5 }, { x: .5, y: Infinity }, { x: -1, y: .5 }, { x: .5, y: 2 }])
      expect(() => projectGuidePoint(point)).toThrow();
    expect(() => projectGuidePoint({ x: .5, y: .5 }, { x: 0, y: 0, width: 0, height: 1 })).toThrow();
    expect(() => projectGuidePoint({ x: .5, y: .5 }, { x: 0, y: 0, width: 1e-310, height: 1e-310 })).toThrow();
  });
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
  test("selecting a marker without pointer movement preserves its exact position", () => {
    const original = { x: .848, y: .847 };
    const pointer = { x: 300, y: 750 };
    expect(dragGuidePoint({ left: 15, top: 372, width: 331, height: 206.875 }, original, pointer, pointer))
      .toEqual(original);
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
  test("cropped landscape pointer positions map to original source coordinates", () => {
    // Source 1600×900, crop 800×360, displayed 400×180 at a scrolled offset.
    const bounds = { left: -80, top: 30, width: 400, height: 180 };
    const crop = { x: .25, y: .2, width: .5, height: .4 };
    expect(pointFromPointer(bounds, 120, 120, crop)).toEqual({ x: .5, y: .4 });
    const edge = pointFromPointer(bounds, -200, 300, crop);
    expect(edge.x).toBe(.25);
    expect(edge.y).toBeCloseTo(.6, 12);
  });
  test("portrait crop retains the same source target when its display is resized", () => {
    const crop = { x: .125, y: .25, width: .5, height: .5 };
    const bounds = displayedImageBounds({ left: 10, top: 20, width: 400, height: 400 }, 180, 320);
    expect(pointFromPointer(bounds, 210, 220, crop)).toEqual({ x: .375, y: .5 });
    const smaller = displayedImageBounds({ left: 10, top: 20, width: 200, height: 200 }, 180, 320);
    expect(pointFromPointer(smaller, 110, 120, crop)).toEqual({ x: .375, y: .5 });
  });
  test("cropped drag preserves grab offset and clamps interactive movement to the visible source region", () => {
    const bounds = { left: -80, top: 30, width: 400, height: 180 };
    const crop = { x: .25, y: .2, width: .5, height: .4 };
    const original = { x: .5, y: .4 };
    expect(dragGuidePoint(bounds, original, { x: 130, y: 115 }, { x: 170, y: 160 }, crop))
      .toEqual({ x: .55, y: .5 });
    const edge = dragGuidePoint(bounds, original, { x: 130, y: 115 }, { x: -1000, y: 1000 }, crop);
    expect(edge.x).toBe(.25);
    expect(edge.y).toBeCloseTo(.6, 12);
    expect(original).toEqual({ x: .5, y: .4 });
  });
  test("cropped keyboard movement retains source-normalized increments", () => {
    const crop = { x: .25, y: .2, width: .5, height: .4 };
    expect(moveGuidePoint({ x: .5, y: .4 }, "ArrowRight", false, crop)).toEqual({ x: .51, y: .4 });
    expect(moveGuidePoint({ x: .25, y: .2 }, "ArrowLeft", true, crop)).toEqual({ x: .25, y: .2 });
    const edge = moveGuidePoint({ x: .75, y: .6 }, "ArrowDown", false, crop)!;
    expect(edge.x).toBe(.75);
    expect(edge.y).toBeCloseTo(.6, 12);
  });
  test("malformed crop geometry never produces a saved-point candidate", () => {
    const bounds = { left: 0, top: 0, width: 400, height: 200 };
    for (const crop of [
      { x: .2, y: .2, width: 0, height: .5 },
      { x: -.1, y: .2, width: .5, height: .5 },
      { x: .75, y: .2, width: .5, height: .5 },
      { x: 1, y: .2, width: Number.MIN_VALUE, height: .5 },
      { x: .2, y: 1, width: .5, height: Number.MIN_VALUE },
      { x: .2, y: .2, width: .5, height: Infinity },
    ]) {
      expect(() => pointFromPointer(bounds, 100, 100, crop)).toThrow();
      expect(() => dragGuidePoint(bounds, { x: .5, y: .5 }, { x: 100, y: 100 }, { x: 120, y: 120 }, crop)).toThrow();
      expect(() => moveGuidePoint({ x: .5, y: .5 }, "ArrowRight", false, crop)).toThrow();
    }
  });
});


test("percent display removes only equivalent noise while keeping precise and boundary coordinates", () => {
  for (const [point, text] of [[0, "0"], [1, "100"], [.55, "55"], [.551, "55.1"], [.005, "0.5"],
    [.5512345678901234, "55.12345678901234"]] as const) {
    expect(formatGuidePercent(point)).toBe(text);
    expect(parseGuidePercent(text)).toBe(point);
  }
  for (const point of [.5500000000000002, .12345678901234567, 1 / 3, Number.MIN_VALUE, .9999999999999999]) {
    const display = formatGuidePercent(point);
    expect(parseGuidePercent(display, point)).toBe(point);
    expect(display).not.toBe("55");
  }
});

test("untouched axes retain exact original doubles even when percent multiplication is not invertible", () => {
  for (const original of [1 / 3, .12345678901234567, .4567890123456789]) {
    const text = formatGuidePercent(original);
    expect(parseGuidePercent(text, original)).toBe(original);
    expect(parseGuidePercent("55.123456789012345", original)).toBe(Number("55.123456789012345") / 100);
  }
});

test("fine keyboard increments remain distinct without reducing percent input precision", () => {
  const point = moveGuidePoint({ x: .55, y: .25 }, "ArrowRight", true)!;
  expect(point.x).toBe(.551);
  expect(formatGuidePercent(point.x)).toBe("55.1");
  const precise = "0.000000000123456789";
  expect(parseGuidePercent(precise)).toBe(Number(precise) / 100);
  const source = Number(precise) / 100;
  expect(parseGuidePercent(formatGuidePercent(source), source)).toBe(source);
});

test("an explicitly edited shorter percentage changes a genuinely more precise original", () => {
  const original = .5500000000000002;
  expect(formatGuidePercent(original)).not.toBe("55");
  expect(parseGuidePercent("55", original)).toBe(.55);
  expect(parseGuidePercent("55", original)).not.toBe(original);
});

test("retained field baseline preserves a noninvertible proposal axis after a newer peer review", () => {
  const baseline = { x: .55, y: 1 / 3 };
  const fields = { x: "55.123456789012345", y: formatGuidePercent(baseline.y) };
  const peer = { x: .55, y: .777 };
  const proposal = { x: parseGuidePercent(fields.x, baseline.x), y: parseGuidePercent(fields.y, baseline.y) };
  expect(proposal).toEqual({ x: Number(fields.x) / 100, y: 1 / 3 });
  expect(proposal.y).not.toBe(peer.y);
  expect(fields).toEqual({ x: "55.123456789012345", y: formatGuidePercent(1 / 3) });
});
