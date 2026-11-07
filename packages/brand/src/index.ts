import catalog from "./catalog.generated.json";
import { isBrandTheme, brandDirections, defaultBrandDirection, type BrandTheme, type BrandDirection } from "./palettes";
import { animateBrandSvg } from './motion';
import { brandStates, type BrandState } from './states';
import { recolorBrandSvg } from "./recolor";

export { brandThemes, brandPalettes, tonalBrandPalettes, brandThemeColors, brandDirections, defaultBrandDirection, isBrandTheme, type BrandTheme, type BrandPalette, type BrandDirection, type BrandThemeColors } from "./palettes";
export { brandStates, type BrandState } from './states';
export { brandMotionNotes } from './motion';
export const brandLogoVariants = ["horizontal", "horizontal-reverse", "stacked", "wordmark", "wordmark-reverse", "monochrome", "monochrome-reverse"] as const;
export type BrandLogoVariant = typeof brandLogoVariants[number];
export type BrandAssetKind = "app-icon" | "favicon" | "mascot" | "state" | "logo";
export interface BrandAssetOptions {
  theme?: BrandTheme;
  direction?: BrandDirection;
  kind?: BrandAssetKind;
  state?: BrandState;
  /** Every expression supports opt-in motion. */
  animated?: boolean;
  variant?: BrandLogoVariant;
}
const cache = new Map<string, string>();

function assetPath(options: BrandAssetOptions, theme: BrandTheme): keyof typeof catalog {
  const state = options.state ?? "curious";
  if (!brandStates.includes(state)) throw new Error(`Unknown Ossie state: ${state}`);
  switch (options.kind ?? "app-icon") {
    case "app-icon": return `icons/ossie-app-icon-${theme === "midnight-signal" ? "dark" : "light"}.svg`;
    case "favicon": return "icons/ossie-favicon.svg";
    case "mascot": return "mascot/ossie-a1.svg";
    case "logo": {
      const variant = options.variant ?? "horizontal";
      if (!brandLogoVariants.includes(variant)) throw new Error(`Unknown Ossie logo: ${variant}`);
      return `logos/ossie-${variant.startsWith("wordmark") ? variant : `logo-${variant}`}.svg` as keyof typeof catalog;
    }
    case "state": return `states/ossie-${state}.svg` as keyof typeof catalog;
    default: throw new Error(`Unknown Ossie asset kind: ${options.kind}`);
  }
}

/** Self-contained SVG usable in browser img elements and server-side image rendering. */
export function getBrandSvg(options: BrandAssetOptions = {}): string {
  const theme = options.theme ?? "ossie-pop";
  if (!isBrandTheme(theme)) throw new Error(`Unknown Ossie theme: ${theme}`);
  const direction = options.direction ?? defaultBrandDirection;
  if (!brandDirections.includes(direction)) throw new Error(`Unknown Ossie direction: ${direction}`);
  const path = assetPath(options, theme);
  const motion = options.kind === "state" && options.animated;
  const key = `${direction}/${theme}/${path}/${Boolean(motion)}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const still = recolorBrandSvg(catalog[path], theme, direction);
  const svg = motion ? animateBrandSvg(still, options.state ?? 'curious') : still;
  cache.set(key, svg);
  return svg;
}

/** External-image isolation prevents SVG IDs and animation CSS colliding between instances. */
export function getBrandAsset(options: BrandAssetOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(getBrandSvg(options))}`;
}
