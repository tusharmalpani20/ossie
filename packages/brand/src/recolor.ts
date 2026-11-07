import { brandPalettes, tonalBrandPalettes, brandThemeColors, type BrandDirection, type BrandTheme } from "./palettes";

/** Recolour only paint attributes. Geometry, opacity, masks and animation remain intact. */
export function recolorBrandSvg(svg: string, theme: BrandTheme, direction: BrandDirection = 'full'): string {
  const palette = direction === 'full' ? brandPalettes[theme] : tonalBrandPalettes[theme];
  let recolored = svg.replace(/(fill|stroke|stop-color)="(#[\da-f]{6})"/gi, (_attribute, name: string, color: string) => {
    const hex = color.toLowerCase();
    const [r, g, b] = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
    let replacement = color;
    if (hex === "#ffffff") replacement = color;
    else if (hex === "#281132") replacement = palette.night;
    else if (hex === "#f5e9fb") replacement = palette.tile;
    else if (r > 235 && g > 220 && b > 200) replacement = palette.cream;
    else if (r > 220 && g > 140 && g < 220 && b < 140) replacement = palette.accent;
    else if (b > g * 1.2 && r > g * 1.2) {
      const lightness = (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
      replacement = lightness > 0.6 ? palette.body : lightness > 0.33 ? palette.shade : palette.ink;
    }
    return `${name}="${replacement}"`;
  });
  if (direction !== 'current') {
    recolored = recolored.replace(/<path\b[^>]*data-part="([^"]+)"[^>]*>/g, (tag, part: string) => {
      const cup = /^(raised-arm|left-arm|right-arm)-cup-/.test(part);
      if (!cup && !(direction === 'accent' && part === 'rear-left-arm')) return tag;
      return tag.replace(/fill="[^"]*"/, `fill="${palette.accent}"`);
    });
  }
  // Floating marks sit on the theme ground, unlike facial ink on the light body.
  // Moonstone needs its jade accent here so dots, sleep marks and hearts remain visible.
  const accents = recolored.indexOf('<g data-part="state-accents"');
  if (brandThemeColors[theme].dark && accents >= 0) {
    const floating = recolored.slice(accents).replace(/(fill|stroke)="(#[\da-f]{6})"/gi, (paint, attribute: string, color: string) =>
      [palette.ink, palette.shade].some(ink => ink.toLowerCase() === color.toLowerCase())
        ? `${attribute}="${palette.accent}"` : paint);
    recolored = recolored.slice(0, accents) + floating;
  }
  // Square app/favicon tiles are surfaces, separate from cream eyes and suction cups.
  const tile = direction === 'current' ? palette.tile : brandThemeColors[theme].soft;
  return recolored.replace(/(<rect width="512" height="512" rx="112" fill=")[^"]+("\s*\/>)/g,
    `$1${tile}$2`);
}
