import { expect, test } from 'bun:test';
import { drawPlacementRectangle, fitPlacementRectangle } from './DemoOverlayPlacementCapture';

const crop = { x: .25, y: .25, width: .5, height: .5 };
test('a click at a cropped screenshot edge fits the default rectangle inside that crop', () => {
  expect(fitPlacementRectangle({ x: 0, y: 0, width: .25, height: .125 }, { x: .75, y: .75 }, crop))
    .toEqual({ x: .5, y: .625, width: .25, height: .125 });
  expect(fitPlacementRectangle({ x: 0, y: 0, width: .5, height: .5 }, { x: .5, y: .5 }, { x: .25, y: .25, width: .125, height: .125 }))
    .toEqual({ x: .25, y: .25, width: .125, height: .125 });
});
test('drawing backwards retains source coordinates and a positive rectangle', () => {
  expect(drawPlacementRectangle({ x: .625, y: .625 }, { x: .375, y: .375 }, crop))
    .toEqual({ x: .375, y: .375, width: .25, height: .25 });
});
test('a straight drag has a usable local minimum on its stationary axis', () => {
  const result = drawPlacementRectangle({ x: .375, y: .5 }, { x: .625, y: .5 }, crop);
  expect(result.x).toBe(.375); expect(result.y).toBe(.5); expect(result.width).toBe(.25); expect(result.height).toBe(.01);
});
