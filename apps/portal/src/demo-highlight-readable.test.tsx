import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DemoDraft, DemoHighlight } from "@ossie/shared";
import { DemoHighlightTarget } from "./DemoHighlightTarget";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { groups } from "./draft-editor-fields";

const highlight: DemoHighlight = { id: "h1", type: "highlight", title: "<Navigation>", tooltip: "<script>alert('test')</script>\nPlain text", rect: { x: .1, y: .2, width: .3, height: .4 }, style: "scrim", intensity: "high", color: "highlight", enabled: true };
const draft: DemoDraft = { schemaVersion: 1, kind: "demo", title: "Demo", summary: "", cover: null, chapters: [{ id: "chapter", title: "Chapter", screens: [{ id: "screen", title: "Screen", assetId: "asset", altText: "Screenshot", width: 800, height: 600, fit: "contain", overlays: [highlight] }] }] };

test("Highlight rendering exposes its name and escaped focus-readable tooltip without a navigation control", () => {
  const html = renderToStaticMarkup(<DemoHighlightTarget highlight={highlight} />);
  expect(html).toContain('role="img" aria-label="&lt;Navigation&gt;" tabindex="0" aria-describedby=');
  expect(html).toContain('role="tooltip" tabindex="0"');
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("href=");
  expect(html).toContain("left:10%;top:20%;width:30%;height:40%");
  const noTooltip = renderToStaticMarkup(<DemoHighlightTarget highlight={{ ...highlight, tooltip: "" }} />);
  expect(noTooltip).not.toContain('role="tooltip"');
  expect(noTooltip).not.toContain("aria-describedby");
});

test("retained Highlight review presents full visual payload and no Guide/CTA action claims", () => {
  const html = renderToStaticMarkup(<DemoRetainedGuideReview draft={draft} guide={highlight} />);
  expect(html).toContain("Highlight name:");
  expect(html).toContain("Width 30.0%");
  expect(html).toContain("Scrim");
  expect(html).toContain("high");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("Destination:");
  expect(html).not.toContain("Action:");
  expect(html).not.toContain("Accessible text:");
  const group = groups(draft).find(group => group.id === highlight.id);
  expect(group?.title).toBe("Highlight: <Navigation>");
  expect(group?.fields).toEqual([]);
});


test("tiny Highlight keeps exact visible source geometry separate from its fitted readable target", () => {
  const html = renderToStaticMarkup(<DemoHighlightTarget highlight={{ ...highlight, rect: {x:.985,y:.975,width:.005,height:.005} }} />);
  expect(html).toContain('class="demo-highlight-hit" role="img"');
  expect(html).toContain('class="demo-highlight-rectangle" aria-hidden="true" style="left:98.5%;top:97.5%;width:0.5%;height:0.5%"');
  expect(html.match(/role="img"/g)).toHaveLength(1);
});
