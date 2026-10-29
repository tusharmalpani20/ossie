import { expect, test } from "bun:test";
import { createId, initialDemoCta, type DemoCtaRect, type DemoOverlay } from "@ossie/shared";
import { overlappingDemoCtas } from "./demo-cta-overlap";
const cta = (rect: DemoCtaRect, title = "Continue") => initialDemoCta(createId(), { title, accessibleText: title, rect, style: "primary", destination: { type: "finish" } });

test("CTA overlap detects identical, partial and contained source rectangles without changing order or content", () => {
  const rect = { x: .4, y: .6, width: .25, height: .12 };
  const same = cta(rect), partial = cta({ x: .6, y: .65, width: .2, height: .2 }), inside = cta({ x: .45, y: .62, width: .1, height: .05 });
  const outside = cta({ x: 0, y: 0, width: .2, height: .2 });
  const overlays = [same, outside, partial, inside], before = structuredClone(overlays);
  expect(overlappingDemoCtas(overlays, rect)).toEqual([same, partial, inside]);
  expect(overlays).toEqual(before);
  expect(overlappingDemoCtas(overlays, rect, same.id)).toEqual([partial, inside]);
});

test("touching edges and non-CTA overlays are not CTA overlaps", () => {
  const rect = { x: .1, y: .1, width: .2, height: .2 };
  const right = cta({ x: .3, y: .1, width: .2, height: .2 }), below = cta({ x: .1, y: .3, width: .2, height: .2 });
  const highlight = { ...cta(rect), type: "highlight" } as unknown as DemoOverlay;
  expect(overlappingDemoCtas([right, below, highlight], rect)).toEqual([]);
  expect(overlappingDemoCtas([], rect)).toEqual([]);
});
