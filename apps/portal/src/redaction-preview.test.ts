import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { redactionPixelRegion } from "./redaction-preview-geometry";
import { RedactionPreview } from "./RedactionPreview";
test("redaction confirmation shows one opaque source-relative region, not a crop or blurred image", () => {
  const html = renderToStaticMarkup(
    createElement(RedactionPreview, {
      src: "/protected/source",
      altText: "Workflow",
      region: { x: 0.25, y: 0.125, width: 0.5, height: 0.25 },
      source: { width: 1600, height: 800 },
    }),
  );
  expect(html).toContain("background-color:black");
  expect(html).toContain("left:25%");
  expect(html).toContain("width:50%");
  expect(html).toContain("height:25%");
  expect(html).toContain('src="/protected/source"');
  expect(html).not.toContain("filter=");
});

test("fractional edges cover the outward source pixels and a positive subpixel area remains visible", () => {
  expect(
    redactionPixelRegion(
      { x: 0.105, y: 0.205, width: 0.201, height: 0.301 },
      { width: 100, height: 100 },
    ),
  ).toEqual({ x: 0.1, y: 0.2, width: 0.21, height: 0.31 });
  expect(
    redactionPixelRegion(
      { x: 0.1, y: 0.2, width: 1e-10, height: 1e-10 },
      { width: 100, height: 100 },
    ),
  ).toEqual({ x: 0.1, y: 0.2, width: 0.01, height: 0.01 });
});

test("positive subpixel region on an exact nonzero pixel boundary still covers one pixel", () => {
  expect(
    redactionPixelRegion(
      { x: 0.5, y: 0.5, width: Number.MIN_VALUE, height: Number.MIN_VALUE },
      { width: 800, height: 600 },
    ),
  ).toEqual({ x: 0.5, y: 0.5, width: 1 / 800, height: 1 / 600 });
});
