import themeColors from './theme-colors.generated.json';
/** Brand colours are owned here; Organization theme IDs remain unchanged. */
import { brandThemes, type BrandTheme } from './themes';
export { brandThemes, type BrandTheme } from './themes';

export interface BrandPalette {
  label: string;
  /** Character paints: body, underside/shade and facial ink. Full palette shares deep ink. */
  body: string;
  shade: string;
  ink: string;
  cream: string;
  tile: string;
  night: string;
  accent: string;
}

export const tonalBrandPalettes: Record<BrandTheme, BrandPalette> = {
  "ossie-pop": { label: "Iris", body: "#B69AF7", shade: "#7954C7", ink: "#41216D", cream: "#FFF8ED", tile: "#E9E4FF", night: "#251541", accent: "#FFC845" },
  confetti: { label: "Guava", body: "#D98F79", shade: "#B14D35", ink: "#632D24", cream: "#FFF6EC", tile: "#F5DED1", night: "#402C28", accent: "#C6DED6" },
  "midnight-signal": { label: "Moonstone", body: "#B9ACFF", shade: "#7E6CBF", ink: "#3E3067", cream: "#F8F5FF", tile: "#222536", night: "#171925", accent: "#92D9C7" },
  "citrus-field": { label: "Fern", body: "#8EB296", shade: "#527A5E", ink: "#244332", cream: "#FAFCF0", tile: "#E5EDDF", night: "#21392D", accent: "#D9C9EE" },
  atelier: { label: "Mulberry", body: "#C392B3", shade: "#99577D", ink: "#562C48", cream: "#FFF5F7", tile: "#F0DFEB", night: "#382C36", accent: "#D8DF9B" },
  "quiet-current": { label: "Lagoon", body: "#77BBB5", shade: "#397F79", ink: "#194B48", cream: "#F7FFFA", tile: "#DBEEEA", night: "#173B3B", accent: "#F2B8A2" },
};

export function isBrandTheme(value: unknown): value is BrandTheme {
  return typeof value === "string" && brandThemes.includes(value as BrandTheme);
}

export const brandDirections = ['current', 'accent', 'full'] as const;
export type BrandDirection = typeof brandDirections[number];
export const defaultBrandDirection: BrandDirection = 'full';
export interface BrandThemeColors {
  primary: string; deep: string; soft: string; accent: string; dark: boolean;
}
export const brandThemeColors = themeColors as Record<BrandTheme, BrandThemeColors>;

/** Full theme is the public default; tonal colors remain available through direction=current. */
export const brandPalettes = Object.fromEntries(brandThemes.map(theme => {
  const tonal = tonalBrandPalettes[theme], colors = brandThemeColors[theme];
  return [theme, { ...tonal, body: colors.primary, shade: colors.deep, ink: colors.deep,
    cream: colors.dark ? tonal.cream : colors.soft, tile: colors.soft, accent: colors.accent }];
})) as Record<BrandTheme, BrandPalette>;
