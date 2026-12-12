export type DemoStageZoom = 'fit' | '50' | '75' | '100' | '150' | '200';

/** Reserve room for handles on tiny UI snippets. Larger captures stay at native resolution. Explicit percentages support detailed editing. */
export function demoStageWidth(sourceWidth: number, sourceHeight: number, availableWidth: number,
  zoom: DemoStageZoom, availableHeight = Infinity): number {
  return zoom === 'fit'
    ? Math.min(Math.max(420, sourceWidth), availableWidth, availableHeight * sourceWidth / sourceHeight)
    : sourceWidth * Number(zoom) / 100;
}
