import type { DemoCtaRect, DocumentCrop } from "@ossie/shared";

/** Source-relative intersection only; never refits or rewrites a saved rectangle. */
export function intersectDemoCropRectangle(rect: DemoCtaRect, crop?: DocumentCrop | null): DemoCtaRect | null {
  if (!crop) return { ...rect };
  const x = Math.max(rect.x, crop.x), y = Math.max(rect.y, crop.y);
  const right = Math.min(rect.x + rect.width, crop.x + crop.width);
  const bottom = Math.min(rect.y + rect.height, crop.y + crop.height);
  // Contact along an edge or corner has no visible area and cannot activate.
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
