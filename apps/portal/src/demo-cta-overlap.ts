import type { DemoCta, DemoCtaRect, DemoOverlay } from "@ossie/shared";

/** Inspect authored rectangles without moving any saved Overlay. Edge contact
 * is allowed; ignore only the rounding noise from normalized-coordinate sums. */
export function overlappingDemoCtas(overlays: readonly DemoOverlay[], rect: DemoCtaRect, excludingId?: string): DemoCta[] {
  const tolerance = Number.EPSILON * 8;
  return overlays.filter((overlay): overlay is DemoCta => overlay.type === "cta" && overlay.id !== excludingId &&
    Math.min(rect.x + rect.width, overlay.rect.x + overlay.rect.width) - Math.max(rect.x, overlay.rect.x) > tolerance &&
    Math.min(rect.y + rect.height, overlay.rect.y + overlay.rect.height) - Math.max(rect.y, overlay.rect.y) > tolerance);
}
