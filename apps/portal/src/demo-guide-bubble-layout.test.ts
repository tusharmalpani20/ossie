import { expect, test } from 'bun:test';
import { layoutGuideBubble } from './demo-guide-bubble-layout';

test('requested side attaches to the same normalized target in either source aspect ratio', () => {
  const wide = layoutGuideBubble({ width: 640, height: 400 }, { x: .5, y: .6 }, { width: 200, height: 100 }, 'top');
  expect(wide).toMatchObject({ left: 220, top: 114, width: 200, height: 100, side: 'top', adjusted: false, target: { x: 320, y: 240 } });
  const tall = layoutGuideBubble({ width: 400, height: 640 }, { x: .5, y: .6 }, { width: 120, height: 100 }, 'right');
  expect(tall.target).toEqual({ x: 200, y: 384 });
  expect(tall.left).toBeGreaterThan(tall.target.x);
  expect(tall.left + tall.width).toBeLessThanOrEqual(392);
});

test('preferred side near an edge falls back to a side that fits without changing target', () => {
  const result = layoutGuideBubble({ width: 640, height: 400 }, { x: .01, y: .5 }, { width: 160, height: 140 }, 'left');
  expect(result).toMatchObject({ side: 'right', adjusted: true, left: 32.4, top: 130, target: { x: 6.4, y: 200 }, overlapsTarget: false });
});

test('narrow long content is bounded and reports unavoidable target overlap', () => {
  const result = layoutGuideBubble({ width: 320, height: 160 }, { x: .5, y: .5 }, { width: 500, height: 400 }, 'auto');
  expect(result).toMatchObject({ width: 304, height: 144, left: 8, top: 8, adjusted: true, overlapsTarget: true, target: { x: 160, y: 80 } });
});

test.each(['top','right','bottom','left','auto'] as const)('all source-edge targets stay in the stage for %s', placement => {
  for (const point of [{x:0,y:0},{x:1,y:0},{x:0,y:1},{x:1,y:1}]) {
    const result = layoutGuideBubble({width:390,height:244}, point, {width:250,height:100}, placement);
    expect(result.left).toBeGreaterThanOrEqual(8);
    expect(result.top).toBeGreaterThanOrEqual(8);
    expect(result.left+result.width).toBeLessThanOrEqual(382);
    expect(result.top+result.height).toBeLessThanOrEqual(236);
    expect(result.target).toEqual({x:point.x*390,y:point.y*244});
  }
});

test('invalid geometry cannot produce a misleading placement', () => {
  for (const bounds of [{width:0,height:100},{width:100,height:NaN}])
    expect(()=>layoutGuideBubble(bounds,{x:.5,y:.5},{width:100,height:50},'auto')).toThrow();
  expect(()=>layoutGuideBubble({width:100,height:100},{x:2,y:.5},{width:50,height:50},'auto')).toThrow();
});

test.each(['top', 'right', 'bottom', 'left', 'auto'] as const)('multiline narrow bubble yields a readable scroll viewport clear of the selected target for %s', placement => {
  const result = layoutGuideBubble(
    { width: 350, height: 196.875 }, { x: .5, y: .5 },
    { width: 300, height: 108 }, placement,
  );
  expect(result.target).toEqual({ x: 175, y: 98.4375 });
  expect(result.overlapsTarget).toBe(false);
  expect(['top', 'bottom']).toContain(result.side);
  expect(result.height).toBeGreaterThanOrEqual(52);
  expect(result.height).toBeLessThan(108);
  expect(result.top).toBeGreaterThanOrEqual(8);
  expect(result.top + result.height).toBeLessThanOrEqual(188.875);
  expect(result.left).toBeGreaterThanOrEqual(8);
  expect(result.left + result.width).toBeLessThanOrEqual(342);
  expect(result.adjusted).toBe(true);
  expect(result.clipped).toBe(true);
  if (placement === 'top' || placement === 'bottom') expect(result.side).toBe(placement);
  if (result.side === 'top') expect(result.top + result.height).toBeLessThanOrEqual(result.target.y - 26);
  else expect(result.top).toBeGreaterThanOrEqual(result.target.y + 26);
});

test('vertical clipping requires at least a readable52px viewport; shorter stages retain truthful overlap', () => {
  const readable = layoutGuideBubble({ width: 350, height: 172 }, { x: .5, y: .5 }, { width: 300, height: 108 }, 'bottom');
  expect(readable).toMatchObject({ side: 'bottom', height: 52, top: 112, clipped: true, overlapsTarget: false });
  const short = layoutGuideBubble({ width: 350, height: 171.9 }, { x: .5, y: .5 }, { width: 300, height: 108 }, 'bottom');
  expect(short.height).toBe(108);
  expect(short.overlapsTarget).toBe(true);
});
