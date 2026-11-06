import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DemoDraft, DemoHighlight } from "@ossie/shared";
import { DemoCtaPlacementTarget } from "./DemoCtaPlacementTarget";
import { DemoCtaPlacementPanel } from "./DemoCtaPlacementPanel";
import { DemoHighlightFields } from "./DemoHighlightFields";
import { ctaRectPercentages } from "./demo-cta-save-input";
import { DemoHighlightTarget } from "./DemoHighlightTarget";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { groups } from "./draft-editor-fields";

const highlight: DemoHighlight = { id: "h1", type: "highlight", title: "<Navigation>", tooltip: "<script>alert('test')</script>\nPlain text", rect: { x: .1, y: .2, width: .3, height: .4 }, style: "scrim", intensity: "high", color: "highlight", enabled: true };
const draft: DemoDraft = { schemaVersion: 1, kind: "demo", title: "Demo", summary: "", cover: null, chapters: [{ id: "chapter", title: "Chapter", screens: [{ id: "screen", title: "Screen", assetId: "asset", altText: "Screenshot", width: 800, height: 600, fit: "contain", overlays: [highlight] }] }] };

test("Highlight rendering exposes its name and escaped screen-reader description without a navigation control", () => {
  const html = renderToStaticMarkup(<DemoHighlightTarget highlight={highlight} />);
  expect(html).toContain('role="img" aria-label="&lt;Navigation&gt;" tabindex="0" aria-describedby=');
  expect(html).toContain('class="sr-only"');
  expect(html).not.toContain('role="tooltip"');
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

test("editor Highlight selection uses a named shared Button while retaining exact geometry and disabled state", () => {
  const html = renderToStaticMarkup(<DemoHighlightTarget highlight={highlight} onSelect={() => {}} selected disabled />);
  expect(html).toContain("<button");
  expect(html).toContain('aria-label="Select Highlight: &lt;Navigation&gt;"');
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('disabled=""');
  expect(html).not.toContain('role="img"');
  expect(html).not.toContain("href=");
  expect(html).toContain("left:10%;top:20%;width:30%;height:40%");
  expect(html).toContain("max(44px, 30%)");
});

test("shared rectangle controls name Highlight proposals while keeping CTA defaults", () => {
  const callbacks = { onRect: () => {}, onReview: () => {}, onCancel: () => {}, bounds: () => null, resetKey: "source" };
  const target = renderToStaticMarkup(<DemoCtaPlacementTarget rect={highlight.rect} kind="Highlight" {...callbacks} />);
  expect(target).toContain('aria-label="Move proposed Highlight rectangle"');
  expect(target).toContain('aria-label="Resize proposed Highlight rectangle from bottom right"');
  expect(target).toContain('aria-label="Proposed Highlight rectangle"');
  expect(target).toContain("left:10%;top:20%;width:30%;height:40%");
  const defaults = renderToStaticMarkup(<DemoCtaPlacementTarget rect={highlight.rect} {...callbacks} />);
  expect(defaults).toContain('aria-label="Move proposed CTA rectangle"');
  const panel = renderToStaticMarkup(<DemoCtaPlacementPanel rect={highlight.rect} kind="Highlight" editingTitle="Navigation" disabled={false} onReview={() => {}} onCancel={() => {}} />);
  expect(panel).toContain("Edit Navigation");
  expect(panel).toContain("Continue editing Highlight");
  expect(panel).toContain("edit its name and appearance");
  expect(panel).not.toContain("style and action");
});

test("all rectangle kinds offer a drag area while saved selections can expose handles without masking content", () => {
  const callbacks = { onRect: () => {}, onReview: () => {}, onCancel: () => {}, bounds: () => null, resetKey: "source" };
  const html = renderToStaticMarkup(<DemoCtaPlacementTarget rect={highlight.rect} kind="Highlight" disabled
    controls={<button type="button">Highlight settings</button>} {...callbacks} />);
  expect(html).toContain('aria-label="Drag Highlight area"');
  expect(html).toContain('aria-label="Highlight controls"');
  expect(html).toContain('role="toolbar"');
  expect(html).toContain('aria-label="Move proposed Highlight rectangle"');
  expect(html).toContain('aria-label="Resize proposed Highlight rectangle from bottom right"');
  expect(html).toContain('disabled=""');
  const cta = renderToStaticMarkup(<DemoCtaPlacementTarget rect={highlight.rect} {...callbacks} />);
  expect(cta).toContain('aria-label="Drag CTA area"');
  const note = renderToStaticMarkup(<DemoCtaPlacementTarget kind="Text note" rect={highlight.rect} {...callbacks} />);
  expect(note).toContain('aria-label="Drag Text note area"');
  const selected = renderToStaticMarkup(<DemoCtaPlacementTarget surface={false} autoFocus={false} rect={highlight.rect} {...callbacks} />);
  expect(selected).not.toContain('aria-label="Drag CTA area"');
  expect(selected).not.toContain('autofocus=');
  expect(selected).toContain('Resize proposed CTA rectangle from bottom right');
  expect(cta).not.toContain('role="toolbar"');
});

test("Highlight settings keep editable fields without coordinate inputs or review instructions", () => {
  const html = renderToStaticMarkup(<DemoHighlightFields compact value={highlight}
    numbers={ctaRectPercentages(highlight.rect)} errors={{}} disabled={false} onChange={() => {}} onNumber={() => {}} />);
  expect(html).toContain('demo-highlight-name');
  expect(html).toContain('Screen-reader description');
  expect(html).toContain('Highlight appearance');
  expect(html).not.toContain('Precise position');
  expect(html).not.toContain('demo-highlight-width');
  expect(html).not.toContain('opening this review');
});
