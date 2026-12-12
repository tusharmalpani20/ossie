export type DemoStageZoom = 'fit' | '50' | '75' | '100' | '150' | '200';

/** Fit never enlarges the original. Explicit percentages support detailed editing. */
export function demoStageWidth(sourceWidth: number, sourceHeight: number, availableWidth: number,
  zoom: DemoStageZoom, availableHeight = Infinity): number {
  return zoom === 'fit'
    ? Math.min(sourceWidth, availableWidth, availableHeight * sourceWidth / sourceHeight)
    : sourceWidth * Number(zoom) / 100;
}
