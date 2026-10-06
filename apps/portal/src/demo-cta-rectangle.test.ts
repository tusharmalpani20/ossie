import { expect, test } from 'bun:test';
import { DemoCtaRectGesture, demoCtaHandlePositions, moveDemoCtaRect, resizeDemoCtaRect, nudgeDemoCtaRect } from './demo-cta-rectangle';
const rect = { x: .2, y: .3, width: .4, height: .1 };
test('move clamps the full source rectangle without changing its dimensions', () => {
    expect(moveDemoCtaRect(rect, 10, -10)).toEqual({ x: .6, y: 0, width: .4, height: .1 });
    expect(rect).toEqual({ x: .2, y: .3, width: .4, height: .1 });
    const tiny = { x: .999, y: .999, width: .001, height: .001 };
    expect(moveDemoCtaRect(tiny, -.001, -.001)).toEqual({ ...tiny, x: .998, y: .998 });
});
test('bottom-right resize preserves anchor, stays inside source and uses the local1% floor', () => {
    expect(resizeDemoCtaRect(rect, -10, -10)).toEqual({ ...rect, width: .01, height: .01 });
    expect(resizeDemoCtaRect(rect, 10, 10)).toEqual({ ...rect, width: .8, height: .7 });
    const edge = { x: .999, y: .999, width: .001, height: .001 }, result = resizeDemoCtaRect(edge, -10, -10);
    expect(result.x).toBe(edge.x);
    expect(result.y).toBe(edge.y);
    expect(result.width).toBeCloseTo(.001);
    expect(result.height).toBeCloseTo(.001);
});
test('Arrow movement and accessible resizing use1%, with Shift0.1% precision', () => {
    expect(nudgeDemoCtaRect(rect, 'move', 'ArrowRight', false)?.x).toBeCloseTo(.21);
    expect(nudgeDemoCtaRect(rect, 'move', 'ArrowUp', true)?.y).toBeCloseTo(.299);
    expect(nudgeDemoCtaRect(rect, 'resize', 'ArrowRight', true)?.width).toBeCloseTo(.401);
    expect(nudgeDemoCtaRect(rect, 'resize', 'ArrowDown', false)?.height).toBeCloseTo(.11);
    expect(nudgeDemoCtaRect(rect, 'move', 'Enter', false)).toBeNull();
});
test('pointer deltas use immutable displayed source bounds, not viewport origin or accumulated updates', () => {
    const bounds = { left: 70, top: 90, width: 800, height: 400 }, start = { x: 200, y: 180 }, before = { ...rect }, gesture = new DemoCtaRectGesture(before, 'move', bounds, start);
    before.x = .8;
    bounds.width = 20;
    start.x = 900;
    const moved = gesture.update({ x: 280, y: 220 });
    expect(moved.x).toBeCloseTo(.3);
    expect(moved.y).toBeCloseTo(.4);
    expect(moved.width).toBe(rect.width);
    expect(gesture.update({ x: 360, y: 260 })).toEqual({ ...rect, x: .4, y: .5 });
    expect(gesture.cancel()).toEqual(rect);
    const resize = new DemoCtaRectGesture(rect, 'resize', { left: 0, top: 0, width: 400, height: 200 }, { x: 0, y: 0 });
    expect(resize.update({ x: 40, y: 20 })).toEqual({ ...rect, width: .5, height: .2 });
});
test('invalid native geometry, bounds and nonfinite pointer values reject without changing a proposal', () => {
    for (const bad of [{ ...rect, width: 0 }, { ...rect, x: .9 }, { ...rect, height: NaN }])
        expect(() => moveDemoCtaRect(bad, 0, 0)).toThrow();
    expect(() => new DemoCtaRectGesture(rect, 'move', { left: 0, top: 0, width: 0, height: 400 }, { x: 0, y: 0 })).toThrow();
    expect(() => moveDemoCtaRect(rect, Infinity, 0)).toThrow();
    expect(() => resizeDemoCtaRect(rect, 0, NaN)).toThrow();
});
test('display-only44px handles stay separate for tiny rectangles at source corners', () => {
    for (const value of [{ x: 0, y: 0, width: .01, height: .01 }, { x: .99, y: .99, width: .01, height: .01 }]) {
        const original = { ...value }, bounds = { left: 0, top: 0, width: 360, height: 240 }, p = demoCtaHandlePositions(value, bounds);
        expect(Math.abs(p.move.x - p.resize.x) * bounds.width).toBeGreaterThanOrEqual(44 - 1e-9);
        for (const point of [p.move, p.resize]) {
            expect(point.x).toBeGreaterThanOrEqual(0);
            expect(point.y).toBeGreaterThanOrEqual(0);
            expect(point.x * bounds.width + 44).toBeLessThanOrEqual(bounds.width);
            expect(point.y * bounds.height + 44).toBeLessThanOrEqual(bounds.height);
        }
        expect(value).toEqual(original);
    }
    const tall = demoCtaHandlePositions({ x: .1, y: .1, width: .01, height: .01 }, { left: 0, top: 0, width: 60, height: 400 });
    expect(Math.abs(tall.move.y - tall.resize.y) * 400).toBeGreaterThanOrEqual(44);
});
