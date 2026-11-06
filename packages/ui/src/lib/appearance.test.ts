import { expect, test } from 'bun:test';
import { dirname, resolve } from 'node:path';
import { appearancePresetIds, appearanceFontPairIds } from '@ossie/shared';
import { appearancePresets, appearanceFontPairs, appearanceFontCss, selectableAppearanceFontPairIds } from './appearance';

test('registered presets and approved pairs cover the wire IDs without inventing another font', () => {
  expect(Object.keys(appearancePresets)).toEqual([...appearancePresetIds]);
  expect(Object.keys(appearanceFontPairs)).toEqual([...appearanceFontPairIds]);
  for (const id of appearancePresetIds) expect(appearanceFontPairs[appearancePresets[id].defaultFontPair]).toBeDefined();
  expect(appearanceFontPairs['midnight-signal']).toBe(appearanceFontPairs['ossie-pop']);
  expect(appearanceFontPairs['quiet-current']).toBe(appearanceFontPairs['citrus-field']);
});

test('font picker offers four distinct directions independently of the six color themes', () => {
  expect(selectableAppearanceFontPairIds.map(id => ({ name: appearanceFontPairs[id].name, label: appearanceFontPairs[id].label }))).toEqual([
    { name: 'Studio', label: 'Instrument Sans' },
    { name: 'Companion', label: 'Plus Jakarta Sans' },
    { name: 'Character', label: 'Bricolage Grotesque / DM Sans' },
    { name: 'Editorial', label: 'Literata / Instrument Sans' },
  ]);
});

test('exportable font metadata resolves installed font faces, local resources and licenses', async () => {
  const uiRoot = resolve(import.meta.dir, '../..');
  const fonts = new Set(Object.values(appearanceFontPairs).flatMap(pair => [pair.display, pair.body]));
  expect(fonts.size).toBe(5);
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

function luminance(hex: string): number {
  const digits = hex.slice(1);
  const expanded = digits.length === 3 ? [...digits].map(digit => digit + digit).join('') : digits;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) throw new Error('Expected an opaque CSS hex color');
  const linear = [0, 2, 4].map(offset => {
    const srgb = Number.parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
  });
  return .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!;
}

test.each([...appearancePresetIds])('primary-action normal text meets 4.5:1 contrast in %s', async preset => {
  const css = await Bun.file(resolve(import.meta.dir, '../styles/themes.css')).text();
  const palette = [...css.matchAll(new RegExp(`\\[data-ossie-theme="${preset}"\\]\\s*\\{([^}]+)\\}`, 'g'))]
    .map(match => match[1]!).find(declarations => /--main\s*:/.test(declarations));
  if (!palette) throw new Error(`Missing actual CSS palette: ${preset}`);
  const token = (name: string) => {
    const value = new RegExp(`--${name}\\s*:\\s*(#[0-9a-f]+)\\s*;`, 'i').exec(palette)?.[1];
    if (!value) throw new Error(`Missing opaque primary-action token: ${preset}/${name}`);
    return luminance(value);
  };
  const background = token('main'), foreground = token('main-foreground');
  const contrast = (Math.max(background, foreground) + .05) / (Math.min(background, foreground) + .05);
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});
