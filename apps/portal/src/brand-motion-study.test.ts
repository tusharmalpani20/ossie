import { expect, test } from 'bun:test';
import { brandStates, brandThemes, getBrandSvg } from '@ossie/brand';
import { animateBrandStudy } from './brand-motion-study';

const pathData = (svg: string) => [...svg.matchAll(/\bd="([^"]+)"/g)].map(match => match[1]);

test('motion studies keep original artwork and local SVG references valid for every expression and theme', () => {
  for (const theme of brandThemes) for (const state of brandStates) {
    const source = getBrandSvg({ theme, kind: 'state', state });
    const motion = animateBrandStudy(source, state);
    expect(motion).toContain(`data-study-motion="${state}"`);
    expect(motion).toContain('@media (prefers-reduced-motion: reduce)');
    expect(motion).toContain('animation:none!important');
    for (const path of pathData(source)) expect(pathData(motion)).toContain(path);
    const ids = [...motion.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    expect(ids.length).toBe(new Set(ids).size);
    for (const reference of motion.matchAll(/(?:url\(#|href="#)([^)"\s]+)/g)) expect(ids).toContain(reference[1]);
    expect(motion).not.toMatch(/<(?:script|image)\b/);
  }
});

test('thinking and working animate their existing dots, and welcome moves one isolated complete arm', () => {
  const thinking = animateBrandStudy(getBrandSvg({ kind: 'state', state: 'thinking' }), 'thinking');
  const working = animateBrandStudy(getBrandSvg({ kind: 'state', state: 'working' }), 'working');
  const welcome = animateBrandStudy(getBrandSvg({ kind: 'state', state: 'welcome' }), 'welcome');
  expect(thinking).toContain('[data-part="thought-dots"]');
  expect(working).toContain('[data-part="activity-dots"]');
  expect(welcome).toContain('class="study-wave-arm"');
  expect(welcome).toContain('mask="url(#study-welcome-rest)"');
  expect(welcome.match(/data-part="body-silhouette"/g)).toHaveLength(1);
  expect(welcome.match(/href="#study-welcome-source"/g)).toHaveLength(2);
});
