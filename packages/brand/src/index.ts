import catalog from "./catalog.generated.json";
import { isBrandTheme, type BrandTheme } from "./palettes";
import { recolorBrandSvg } from "./recolor";

export { brandThemes, brandPalettes, isBrandTheme, type BrandTheme, type BrandPalette } from "./palettes";
export const brandStates = ["curious", "welcome", "thinking", "working", "celebrate", "wink", "resting", "encourage"] as const;
export type BrandState = typeof brandStates[number];
export const brandLogoVariants = ["horizontal", "horizontal-reverse", "stacked", "wordmark", "wordmark-reverse", "monochrome", "monochrome-reverse"] as const;
export type BrandLogoVariant = typeof brandLogoVariants[number];
export type BrandAssetKind = "app-icon" | "favicon" | "mascot" | "state" | "logo";
export interface BrandAssetOptions {
  theme?: BrandTheme;
  kind?: BrandAssetKind;
  state?: BrandState;
  /** Only curious, thinking and celebrate have supplied animations. */
  animated?: boolean;
  variant?: BrandLogoVariant;
}
const animations: Partial<Record<BrandState, string>> = {
  curious: "hello", thinking: "thinking", celebrate: "celebrate",
};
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
    case "state": return (options.animated && animations[state]
      ? `animated/ossie-${animations[state]}-animated.svg`
      : `states/ossie-${state}.svg`) as keyof typeof catalog;
    default: throw new Error(`Unknown Ossie asset kind: ${options.kind}`);
  }
}

/** Self-contained SVG usable in browser img elements and server-side image rendering. */
export function getBrandSvg(options: BrandAssetOptions = {}): string {
  const theme = options.theme ?? "ossie-pop";
  if (!isBrandTheme(theme)) throw new Error(`Unknown Ossie theme: ${theme}`);
  const path = assetPath(options, theme);
  const key = `${theme}/${path}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const svg = recolorBrandSvg(catalog[path], theme);
  cache.set(key, svg);
  return svg;
}

/** External-image isolation prevents SVG IDs and animation CSS colliding between instances. */
export function getBrandAsset(options: BrandAssetOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(getBrandSvg(options))}`;
}
