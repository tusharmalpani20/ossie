import { expect, test } from "bun:test";
import { resizeCropCorner, cropHandlePositions, beginCropGesture, updateCropGesture } from "./crop-geometry";
const rectangle = { x: 0.2, y: 0.3, width: 0.5, height: 0.4 };
const minimum = { width: 0.01, height: 0.02 };
function near(actual: typeof rectangle, expected: typeof rectangle) {
    for (const key of ["x", "y", "width", "height"] as const)
        expect(actual[key]).toBeCloseTo(expected[key], 12);
}
test("each corner moves independently while retaining its opposite corner", () => {
    near(resizeCropCorner(rectangle, "nw", .1, .1, minimum), { x: .3, y: .4, width: .4, height: .3 });
    near(resizeCropCorner(rectangle, "ne", -.1, .1, minimum), { x: .2, y: .4, width: .4, height: .3 });
    near(resizeCropCorner(rectangle, "sw", .1, -.1, minimum), { x: .3, y: .3, width: .4, height: .3 });
    near(resizeCropCorner(rectangle, "se", -.1, -.1, minimum), { x: .2, y: .3, width: .4, height: .3 });
    expect(rectangle).toEqual({ x: .2, y: .3, width: .5, height: .4 });
});
test("crossing both opposite edges stops at the one-source-pixel minimum", () => {
    near(resizeCropCorner(rectangle, "nw", 2, 2, minimum), { x: .69, y: .68, width: .01, height: .02 });
    near(resizeCropCorner(rectangle, "ne", -2, 2, minimum), { x: .2, y: .68, width: .01, height: .02 });
    near(resizeCropCorner(rectangle, "sw", 2, -2, minimum), { x: .69, y: .3, width: .01, height: .02 });
    near(resizeCropCorner(rectangle, "se", -2, -2, minimum), { x: .2, y: .3, width: .01, height: .02 });
});
test("all expanding corners stop at the source boundary without moving the anchor", () => {
    near(resizeCropCorner(rectangle, "nw", -2, -2, minimum), { x: 0, y: 0, width: .7, height: .7 });
    near(resizeCropCorner(rectangle, "ne", 2, -2, minimum), { x: .2, y: 0, width: .8, height: .7 });
    near(resizeCropCorner(rectangle, "sw", -2, 2, minimum), { x: 0, y: .3, width: .7, height: .7 });
    near(resizeCropCorner(rectangle, "se", 2, 2, minimum), { x: .2, y: .3, width: .8, height: .7 });
});
test("tiny edge crops retain separate in-viewport 44px targets and exact visual corners", () => {
    for (const x of [0, .999])
        for (const y of [0, .999]) {
            const positions = cropHandlePositions({ x, y, width: .001, height: .001 }, { width: 300, height: 180 });
            const values = Object.values(positions);
            for (const p of values) {
                expect(p.x).toBeGreaterThanOrEqual(22);
                expect(p.x).toBeLessThanOrEqual(278);
                expect(p.y).toBeGreaterThanOrEqual(22);
                expect(p.y).toBeLessThanOrEqual(158);
            }
            for (let i = 0; i < 4; i++)
                for (let j = i + 1; j < 4; j++)
                    expect(Math.abs(values[i]!.x - values[j]!.x) >= 44 || Math.abs(values[i]!.y - values[j]!.y) >= 44).toBe(true);
            expect(positions.nw.cornerX).toBe(x * 300);
            expect(positions.se.cornerY).toBe((y + .001) * 180);
        }
});
test("gesture uses frozen source bounds, and refuses a changed viewport or original", () => {
    const bounds = { left: 10, top: 20, width: 200, height: 100 };
    const source = { width: 1000, height: 500 };
    const gesture = beginCropGesture({ x: 50, y: 50 }, bounds, source, "original", rectangle, "nw");
    near(updateCropGesture(gesture, { x: 70, y: 60 }, bounds, source, "original")!, { x: .3, y: .4, width: .4, height: .3 });
    expect(updateCropGesture(gesture, { x: 70, y: 60 }, { ...bounds, width: 201 }, source, "original")).toBeUndefined();
    expect(updateCropGesture(gesture, { x: 70, y: 60 }, bounds, { ...source, width: 2000 }, "original")).toBeUndefined();
    expect(updateCropGesture(gesture, { x: 70, y: 60 }, bounds, source, "replacement")).toBeUndefined();
    bounds.width = 250;
    source.width = 2000;
    expect(gesture.bounds.width).toBe(200);
    expect(gesture.source.width).toBe(1000);
});

test("subpixel source-edge crops never extend beyond their available anchored space", () => {
  const pixel = { width: 1 / 1440, height: 1 / 900 };
  for (const x of [0, .9999]) for (const y of [0, .9999]) {
    const tiny = { x, y, width: .0001, height: .0001 };
    for (const corner of ["nw", "ne", "sw", "se"] as const) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      const result = resizeCropCorner(tiny, corner, dx, dy, pixel);
      expect(result.x).toBeGreaterThanOrEqual(0); expect(result.y).toBeGreaterThanOrEqual(0);
      expect(result.width).toBeGreaterThan(0); expect(result.height).toBeGreaterThan(0);
      expect(result.x + result.width).toBeLessThanOrEqual(1);
      expect(result.y + result.height).toBeLessThanOrEqual(1);
      expect(corner.endsWith("w") ? result.x + result.width : result.x).toBeCloseTo(corner.endsWith("w") ? tiny.x + tiny.width : tiny.x, 14);
      expect(corner.startsWith("n") ? result.y + result.height : result.y).toBeCloseTo(corner.startsWith("n") ? tiny.y + tiny.height : tiny.y, 14);
    }
    expect(tiny).toEqual({ x, y, width: .0001, height: .0001 });
  }
});

test('native DOMRect prototype getters are captured as frozen coordinates, so pointer updates do not falsely cancel', () => {
  // getBoundingClientRect returns these fields through the DOMRect prototype,
  // unlike the plain-object bounds in the other independently worked examples.
  class BrowserBounds {
    get left() { return 10; }
    get top() { return 20; }
    get width() { return 200; }
    get height() { return 100; }
  }
  const bounds = new BrowserBounds(), source={width:1000,height:500};
  const gesture=beginCropGesture({x:50,y:50},bounds,source,'original',rectangle,'nw');
  expect(gesture.bounds).toEqual({left:10,top:20,width:200,height:100});
  near(updateCropGesture(gesture,{x:70,y:60},bounds,source,'original')!,{x:.3,y:.4,width:.4,height:.3});
});
