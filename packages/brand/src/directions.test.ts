import { expect, test } from 'bun:test';
import { getBrandSvg } from './index';

test('full Iris palette is the default while both earlier directions remain explicit choices', () => {
  const normal = getBrandSvg({ kind: 'state' });
  const full = getBrandSvg({ kind: 'state', direction: 'full' });
  const current = getBrandSvg({ kind: 'state', direction: 'current' });
  const accent = getBrandSvg({ kind: 'state', direction: 'accent' });
  expect(normal).toBe(full);
  expect(normal).toContain('fill="#6C4DF6"');
  expect(normal).toContain('stop-color="#1F0F4D"');
  expect(normal).toContain('stop-color="#E9E4FF"');
  expect(normal).toMatch(/data-part="raised-arm-cup-220" fill="#FFC845"/);
  expect(current).toContain('fill="#B69AF7"');
  expect(current).not.toMatch(/data-part="raised-arm-cup-220" fill="#FFC845"/);
  expect(accent).toMatch(/data-part="raised-arm-cup-220" fill="#FFC845"/);
  expect(accent).toMatch(/data-part="rear-left-arm" fill="#FFC845"/);
  expect(current).not.toBe(accent);
});

test('Moonstone keeps pale eyes and readable dark pupils in the full-palette default', () => {
  const svg = getBrandSvg({ theme: 'midnight-signal', kind: 'state' });
  expect(svg).toContain('stop-color="#F8F5FF"');
  expect(svg).toContain('stop-color="#171925"');
  expect(svg).toMatch(/data-part="raised-arm-cup-220" fill="#92D9C7"/);
});

test('the generated downloads and runtime API agree for all eight animations in every direction', async () => {
  const { readFile } = await import('node:fs/promises');
  const { brandDirections, brandStates, brandThemes } = await import('./index');
  for (const direction of brandDirections) for (const theme of brandThemes) for (const state of brandStates) {
    const file = new URL(`../generated/directions/${direction}/${theme}/animated/ossie-${state}-animated.svg`, import.meta.url);
    const exported = await readFile(file, 'utf8');
    expect(exported).toBe(getBrandSvg({ direction, theme, state, kind: 'state', animated: true }));
  }
});

test('full-palette colors track the canonical UI theme tokens', async () => {
  const { readFile } = await import('node:fs/promises');
  const { brandThemeColors, brandThemes } = await import('./index');
  const css = await readFile(new URL('../../ui/src/styles/themes.css', import.meta.url), 'utf8');
  for (const theme of brandThemes) {
    const block = [...css.matchAll(/\[data-ossie-theme="([^"]+)"\]\s*\{([^}]+)\}/g)]
      .find(match => match[1] === theme && match[2].includes('--main:'))![2];
    for (const [role, token] of [['primary', 'main'], ['soft', 'secondary-background'], ['accent', 'highlight']] as const) {
      expect(block.toUpperCase()).toContain(`--${token.toUpperCase()}: ${brandThemeColors[theme][role]}`);
    }
  }
  expect(() => getBrandSvg({ direction: 'missing' as never })).toThrow('Unknown Ossie direction');
});
