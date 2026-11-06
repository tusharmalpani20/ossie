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
export type AppearanceFontPair = { name: string; label: string; display: AppearanceFont; body: AppearanceFont };

function font(packageName: string, family: string, fallback = 'sans-serif'): AppearanceFont {
  const stylesheet = `${packageName}/wght.css`;
  return { family, packageName, stylesheet, appStylesheet: stylesheet, fallback };
}
const bricolage = font('@fontsource-variable/bricolage-grotesque', 'Bricolage Grotesque Variable', 'ui-sans-serif, system-ui, sans-serif');
const dmSans = font('@fontsource-variable/dm-sans', 'DM Sans Variable', 'ui-sans-serif, system-ui, sans-serif');
const instrument = font('@fontsource-variable/instrument-sans', 'Instrument Sans Variable', 'ui-sans-serif, system-ui, sans-serif');
const jakarta = font('@fontsource-variable/plus-jakarta-sans', 'Plus Jakarta Sans Variable', 'ui-sans-serif, system-ui, sans-serif');
const literata = font('@fontsource-variable/literata', 'Literata Variable', 'ui-serif, Georgia, serif');
const studio: AppearanceFontPair = { name: 'Studio', label: 'Instrument Sans', display: instrument, body: instrument };
const companion: AppearanceFontPair = { name: 'Companion', label: 'Plus Jakarta Sans', display: jakarta, body: jakarta };

/** One visible choice per direction. Stored aliases still resolve without a data migration. */
export const selectableAppearanceFontPairIds = ['ossie-pop', 'citrus-field', 'confetti', 'atelier'] as const satisfies readonly AppearanceFontPairId[];

/** Stable persisted IDs now resolve to four curated directions and five font resources. */
export const appearanceFontPairs: Readonly<Record<AppearanceFontPairId, AppearanceFontPair>> = {
  'ossie-pop': studio,
  confetti: { name: 'Character', label: 'Bricolage Grotesque / DM Sans', display: bricolage, body: dmSans },
  'midnight-signal': studio,
  'citrus-field': companion,
  atelier: { name: 'Editorial', label: 'Literata / Instrument Sans', display: literata, body: instrument },
  'quiet-current': companion,
};
export const appearancePresets: Readonly<Record<AppearancePresetId, AppearancePreset>> = {
  'ossie-pop': { label: 'Iris', defaultFontPair: 'ossie-pop' },
  confetti: { label: 'Guava', defaultFontPair: 'confetti' },
  'midnight-signal': { label: 'Moonstone', defaultFontPair: 'ossie-pop' },
  'citrus-field': { label: 'Fern', defaultFontPair: 'citrus-field' },
  atelier: { label: 'Mulberry', defaultFontPair: 'atelier' },
  'quiet-current': { label: 'Lagoon', defaultFontPair: 'citrus-field' },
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
