import { expect, test } from 'bun:test';
import catalog from './catalog.generated.json';
import { animateBrandSvg } from './motion';
import type { BrandState } from './states';

const states: BrandState[] = ['curious', 'welcome', 'thinking', 'working', 'celebrate', 'wink', 'resting', 'encourage'];
const paths = (svg: string) => [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*>/g)].map(match => match[1]!);
const pairs = (path: string) => [...path.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)].map(match => [Number(match[1]), Number(match[2])]);

test('every packaged expression has isolated optional motion and a reduced-motion rest pose', () => {
  for (const state of states) {
    const source = catalog[`states/ossie-${state}.svg`];
    const animated = animateBrandSvg(source, state);
    expect(animated).toContain(`data-brand-motion="${state}"`);
    expect(animated).toContain('@keyframes');
    expect(animated).toContain('@media (prefers-reduced-motion: reduce)');
    expect(animated).toContain('animation:none!important');
    expect(paths(animated)).toEqual(paths(source));
    const ids = [...animated.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const ref of animated.matchAll(/url\(#([^)]*)\)/g)) expect(ids).toContain(ref[1]);
  }
});

test('Welcome bends one continuous arm with synchronized paint and clipping, leaving head and body stationary', () => {
  const source = catalog['states/ossie-welcome.svg'];
  const animated = animateBrandSvg(source, 'welcome');
  // The old cut-and-duplicate rig caused visible hand seams and ghost contours.
  expect(animated).not.toContain('<use');
  expect(animated).not.toContain('<mask');
  expect(paths(animated)).toHaveLength(paths(source).length);
  const frames = [...animated.matchAll(/@keyframes brand-arm-\d+\{0%,58%,100%\{d:path\("([^"]+)"\)\}14%,38%\{d:path\("([^"]+)"\)\}26%,49%\{d:path\("([^"]+)"\)\}\}/g)];
  expect(frames.length).toBeGreaterThanOrEqual(6); // Silhouette + its clip, underside and all three cups.
  for (const frame of frames) {
    const rest = pairs(frame[1]!);
    for (const path of [frame[2]!, frame[3]!]) {
      expect(path.match(/[A-Z]/g)).toEqual(frame[1]!.match(/[A-Z]/g));
      const moved = pairs(path);
      expect(moved).toHaveLength(rest.length);
      for (let index = 0; index < rest.length; index++) {
        const [x, y] = rest[index]!;
        expect(moved[index]![1]).toBe(y);
        expect(Math.abs(moved[index]![0]! - x!)).toBeLessThanOrEqual(17.001);
        if (x! <= 340 || y! >= 360) expect(moved[index]![0]).toBe(x);
      }
    }
  }
});
