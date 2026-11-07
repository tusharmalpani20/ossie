import { brandPalettes, getBrandSvg, type BrandTheme, type BrandState } from '@ossie/brand';

export type StudyColors = { primary: string; deep: string; soft: string; accent: string; dark: boolean };
export const colorDirections = ['current', 'accent', 'full'] as const;
export type ColorDirection = typeof colorDirections[number];

/** Experimental paint-only variants; the shipped brand API and source files stay unchanged. */
export function colorBrandStudy(theme: BrandTheme, state: BrandState, direction: ColorDirection, colors: StudyColors, kind: 'state' | 'app-icon' | 'favicon' = 'state') {
  let svg = getBrandSvg({ theme, state, kind });
  if (direction === 'current') return svg;
  const base = brandPalettes[theme];
  if (direction === 'full') {
    const mapping: Record<string, string> = {
      [base.body.toLowerCase()]: colors.primary,
      [base.shade.toLowerCase()]: colors.deep,
      [base.ink.toLowerCase()]: colors.deep,
      [base.cream.toLowerCase()]: colors.dark ? base.cream : colors.soft,
      [base.tile.toLowerCase()]: colors.soft,
    };
    svg = svg.replace(/(fill|stroke|stop-color)="(#[\da-f]{6})"/gi, (whole, attribute: string, color: string) =>
      mapping[color.toLowerCase()] ? `${attribute}="${mapping[color.toLowerCase()]}"` : whole);
  }
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  // Small contrasting details introduce the second hue without competing with the face.
  for (const path of document.querySelectorAll('[data-part="suction-cups"] path')) path.setAttribute('fill', colors.accent);
  if (direction === 'accent') {
    document.querySelector('[data-part="rear-left-arm"]')?.setAttribute('fill', colors.accent);
  }
  for (const tile of document.querySelectorAll('svg > rect[width="512"]')) tile.setAttribute('fill', colors.soft);
  return new XMLSerializer().serializeToString(document.documentElement);
}

export const svgStudyUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
