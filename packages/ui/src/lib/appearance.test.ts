import { expect, test } from 'bun:test';
import { dirname, resolve } from 'node:path';
import { appearancePresetIds, appearanceFontPairIds } from '@ossie/shared';
import { appearancePresets, appearanceFontPairs, appearanceFontCss } from './appearance';

test('registered presets and approved pairs cover the wire IDs without inventing another font', () => {
  expect(Object.keys(appearancePresets)).toEqual([...appearancePresetIds]);
  expect(Object.keys(appearanceFontPairs)).toEqual([...appearanceFontPairIds]);
  for (const id of appearancePresetIds) expect(appearanceFontPairs[appearancePresets[id].defaultFontPair]).toBeDefined();
  expect(appearanceFontPairs.confetti.display).toBe(appearanceFontPairs['ossie-pop'].display);
  expect(appearanceFontPairs.confetti.body).toBe(appearanceFontPairs['ossie-pop'].body);
});

test('exportable font metadata resolves installed font faces, local resources and licenses', async () => {
  const uiRoot = resolve(import.meta.dir, '../..');
  const fonts = new Set(Object.values(appearanceFontPairs).flatMap(pair => [pair.display, pair.body]));
  expect(fonts.size).toBe(10);
  for (const font of fonts) {
    const stylesheetPath = Bun.resolveSync(font.stylesheet, uiRoot);
    const css = await Bun.file(stylesheetPath).text();
    const families = [...css.matchAll(/font-family:\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
    expect(families).toContain(font.family);
    expect(font.stylesheet.startsWith(`${font.packageName}/`)).toBe(true);
    const resources = [...css.matchAll(/url\(['"]?(\.\/files\/[^)'"\s]+)['"]?\)/g)];
    expect(resources.length).toBeGreaterThan(0);
    for (const resource of resources) expect(await Bun.file(resolve(dirname(stylesheetPath), resource[1]!)).exists()).toBe(true);
    expect(await Bun.file(resolve(dirname(stylesheetPath), 'LICENSE')).exists()).toBe(true);
  }
});

test('shipped font cascade stays synchronized with the central registry', async () => {
  const css = await Bun.file(resolve(import.meta.dir, '../styles/themes.css')).text();
  const marker = '/* Generated font rules: appearanceFontCss() in lib/appearance.ts. */';
  expect(css.slice(css.indexOf(marker))).toBe(appearanceFontCss());
});
