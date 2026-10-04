export type DemoStageZoom = 'fit' | '50' | '75' | '100' | '150' | '200';

/** Explicit percentages refer to original pixels; Fit retains the editor height cap. */
export function demoStageWidth(sourceWidth: number, sourceHeight: number, availableWidth: number, zoom: DemoStageZoom): number {
  return zoom === 'fit' ? Math.min(availableWidth, 480 * sourceWidth / sourceHeight) : sourceWidth * Number(zoom) / 100;
}
