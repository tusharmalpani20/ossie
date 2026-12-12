import { expect, test } from "bun:test";
import { guideComposerPosition } from "./useGuideComposerPosition";

test("A compact composer clears edge and center hotspots and uses the surrounding viewport", () => {
  for (const view of [{ width: 700, height: 700 }, { width: 1462, height: 971 }]) {
    const composer = { width: 360, height: 256 };
    for (const x of [0, view.width / 2, view.width]) {
      for (const y of [0, view.height / 2, view.height]) {
        const {left, top} = guideComposerPosition(view, { x, y }, composer);
        expect(left).toBeGreaterThanOrEqual(12);
        expect(top).toBeGreaterThanOrEqual(12);
        expect(top + composer.height).toBeLessThanOrEqual(view.height - 12);
        expect(left + composer.width).toBeLessThanOrEqual(view.width - 12);
        expect(y <= top - 26 || y >= top + composer.height + 26).toBe(true);
      }
    }
  }
});

test("Short viewports use the side of the target when vertical space runs out", () => {
  const size = { width: 340, height: 260 };
  const view = { width: 920, height: 380 };
  expect(guideComposerPosition(view, { x: 800, y: 190 }, size)).toEqual({left: 434, top: 60});
  expect(guideComposerPosition(view, { x: 120, y: 190 }, size)).toEqual({left: 146, top: 60});
});

test("Offscreen targets cannot move the composer out of reach", () => {
  const view = { width: 760, height: 560 }, size = { width: 360, height: 300 };
  for (const x of [-600, 1800]) for (const y of [-500, 1200]) {
    const position = guideComposerPosition(view, { x, y }, size);
    expect(position.left).toBeGreaterThanOrEqual(12);
    expect(position.top).toBeGreaterThanOrEqual(12);
    expect(position.left + size.width).toBeLessThanOrEqual(view.width - 12);
    expect(position.top + size.height).toBeLessThanOrEqual(view.height - 12);
  }
});

test("Rectangle tools position the composer clear of the entire selected area", () => {
  const view = { width: 1280, height: 720 }, size = { width: 360, height: 280 };
  const target = { x: 640, y: 360 }, bounds = { width: 440, height: 192 };
  expect(guideComposerPosition(view, target, size, bounds)).toEqual({ left: 886, top: 220 });
  expect(guideComposerPosition(view, { ...target, y: 80 }, size, bounds)).toEqual({ left: 460, top: 202 });
});
