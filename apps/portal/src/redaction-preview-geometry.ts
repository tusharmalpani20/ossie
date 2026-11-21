import { redactionPixelBounds, type DocumentCrop } from "@ossie/shared";
/** Match the server's outward source-pixel coverage, including positive subpixel regions. */
export function redactionPixelRegion(
  region: DocumentCrop,
  source: { width: number; height: number },
): DocumentCrop {
  const { left, top, right, bottom } = redactionPixelBounds(region, source);
  return {
    x: left / source.width,
    y: top / source.height,
    width: (right - left) / source.width,
    height: (bottom - top) / source.height,
  };
}
