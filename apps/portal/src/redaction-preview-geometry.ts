import type { DocumentCrop } from "@ossie/shared";
/** Match the server's outward source-pixel coverage, including positive subpixel regions. */
export function redactionPixelRegion(
  region: DocumentCrop,
  source: { width: number; height: number },
): DocumentCrop {
  const left = Math.floor(region.x * source.width),
    top = Math.floor(region.y * source.height);
  const right = Math.min(
    source.width,
    Math.max(left + 1, Math.ceil((region.x + region.width) * source.width)),
  );
  const bottom = Math.min(
    source.height,
    Math.max(top + 1, Math.ceil((region.y + region.height) * source.height)),
  );
  return {
    x: left / source.width,
    y: top / source.height,
    width: (right - left) / source.width,
    height: (bottom - top) / source.height,
  };
}
