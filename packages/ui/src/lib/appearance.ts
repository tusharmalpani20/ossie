import {
  appearancePresetIds, appearanceFontPairIds,
  type AppearancePresetId, type AppearanceFontPairId,
} from '@ossie/shared';

export type AppearanceFont = {
  family: string;
  packageName: string;
  stylesheet: string;
  appStylesheet: string;
  fallback: string;
};
export type AppearancePreset = { label: string; defaultFontPair: AppearanceFontPairId };
export type AppearanceFontPair = { label: string; display: AppearanceFont; body: AppearanceFont };

function font(packageName: string, family: string, fallback = 'sans-serif'): AppearanceFont {
  const stylesheet = `${packageName}/wght.css`;
  return { family, packageName, stylesheet, appStylesheet: stylesheet, fallback };
}
const bricolage = font('@fontsource-variable/bricolage-grotesque', 'Bricolage Grotesque Variable', 'ui-sans-serif, system-ui, sans-serif');
const dmSans = font('@fontsource-variable/dm-sans', 'DM Sans Variable', 'ui-sans-serif, system-ui, sans-serif');
const archivoBlack: AppearanceFont = {
  family: 'Archivo Black', packageName: '@fontsource/archivo-black', fallback: 'sans-serif',
  // The app keeps its existing Latin subset; standalone exports retain full coverage.
  stylesheet: '@fontsource/archivo-black/400.css', appStylesheet: '@fontsource/archivo-black/latin-400.css',
};

/** Six approved whole pairs; Pop and Confetti deliberately share the same font resources. */
export const appearanceFontPairs: Readonly<Record<AppearanceFontPairId, AppearanceFontPair>> = {
  'ossie-pop': { label: 'Ossie Pop · Bricolage Grotesque / DM Sans', display: bricolage, body: dmSans },
  confetti: { label: 'Confetti Club · Bricolage Grotesque / DM Sans', display: bricolage, body: dmSans },
  'midnight-signal': {
    label: 'After Hours · Sora / Manrope',
    display: font('@fontsource-variable/sora', 'Sora Variable'),
    body: font('@fontsource-variable/manrope', 'Manrope Variable'),
  },
  'citrus-field': {
    label: 'Citrus Rush · Archivo Black / Archivo', display: archivoBlack,
    body: font('@fontsource-variable/archivo', 'Archivo Variable'),
  },
  atelier: {
    label: 'Paper & Ink · Fraunces / Source Sans 3',
    display: font('@fontsource-variable/fraunces', 'Fraunces Variable', 'serif'),
    body: font('@fontsource-variable/source-sans-3', 'Source Sans 3 Variable'),
  },
  'quiet-current': {
    label: 'Quiet Tide · Newsreader / Work Sans',
    display: font('@fontsource-variable/newsreader', 'Newsreader Variable', 'serif'),
    body: font('@fontsource-variable/work-sans', 'Work Sans Variable'),
  },
};
export const appearancePresets: Readonly<Record<AppearancePresetId, AppearancePreset>> = {
  'ossie-pop': { label: 'Ossie Pop', defaultFontPair: 'ossie-pop' },
  confetti: { label: 'Confetti Club', defaultFontPair: 'confetti' },
  'midnight-signal': { label: 'After Hours', defaultFontPair: 'midnight-signal' },
  'citrus-field': { label: 'Citrus Rush', defaultFontPair: 'citrus-field' },
  atelier: { label: 'Paper & Ink', defaultFontPair: 'atelier' },
  'quiet-current': { label: 'Quiet Tide', defaultFontPair: 'quiet-current' },
};

/** Deterministic font-only block shipped at the end of themes.css; no palette duplication. */
export function appearanceFontCss(): string {
  function rule(selector: string, pair: AppearanceFontPair): string {
    return `${selector} { --font-display:${JSON.stringify(pair.display.family)},${pair.display.fallback}; --font-body:${JSON.stringify(pair.body.family)},${pair.body.fallback}; }`;
  }
  const defaults = appearancePresetIds.map(id => rule(
    `${id === 'ossie-pop' ? ':root,\n' : ''}[data-ossie-theme="${id}"]`,
    appearanceFontPairs[appearancePresets[id].defaultFontPair],
  ));
  // Explicit local pair choices win over equally specific local theme defaults.
  const overrides = appearanceFontPairIds.map(id => rule(`[data-ossie-font-pair="${id}"]`, appearanceFontPairs[id]));
  return [
    '/* Generated font rules: appearanceFontCss() in lib/appearance.ts. */',
    ...defaults, '', ...overrides, '',
  ].join('\n');
}
