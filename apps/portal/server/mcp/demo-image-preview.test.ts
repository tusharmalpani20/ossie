import { expect, test } from "bun:test";
import type { DemoGuide, DemoScreenshotScreen } from "@ossie/shared";
import { documentExportAnnotationColors } from "../document-export-theme";
import { demoImageOverlay } from "./demo-image-preview";

test("the Demo layout preview uses readable dark-theme overlays and honors the Guide pointer", async () => {
  const size = { width: 720, height: 400 };
  const guide: DemoGuide = {
    id: "guide", type: "guide", title: "A guide", body: "Follow this action", accessibleText: "A guide",
    point: { x: .75, y: .5 }, trigger: "click", enabled: true, destination: { type: "next" },
    appearance: { placement: "left", pointerVisible: true },
  };
  const screen: DemoScreenshotScreen = {
    id: "screen", title: "Example", assetId: "image", altText: "Example screenshot", ...size, fit: "contain",
    overlays: [guide, {
      id: "cta", type: "cta", title: "Open settings", accessibleText: "Open settings",
      rect: { x: .05, y: .07, width: .28, height: .1 }, style: "primary",
      trigger: "click", enabled: true, destination: { type: "next" },
    }],
  };
  const colors = await documentExportAnnotationColors("midnight-signal", true);
  const visible = demoImageOverlay(screen, size, colors, guide.id).svg.toString();
  expect(visible).toContain('fill="#222536"');
  expect(visible).toMatch(/fill="#eeeff7"[^>]*>A guide</);
  expect(visible).toMatch(/fill="#171925"[^>]*>Open settings</);
  expect(visible).toContain('<line ');
  guide.appearance!.pointerVisible = false;
  expect(demoImageOverlay(screen, size, colors, guide.id).svg.toString()).not.toContain('<line ');
});
