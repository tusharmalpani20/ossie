import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DemoGuide } from "@ossie/shared";
import { DemoGuidePositionFields } from "./DemoGuidePositionFields";
import type { useDemoGuidePosition } from "./useDemoGuidePosition";

const guide: DemoGuide = {
  id: "guide", type: "guide", title: "Target", accessibleText: "Target", body: "",
  point: { x: .55, y: .12345678901234567 }, trigger: "click", enabled: true, destination: { type: "finish" },
};
function position(): ReturnType<typeof useDemoGuidePosition> {
  return {
    preview: null, fields: null, error: "", invalid: { x: false, y: false }, stale: false, dirty: false,
    begin: () => false, move: () => {}, end: () => {}, cancel: () => {}, cancelDrag: () => {},
    key: () => false, edit: () => {}, applyFields: () => false, reviewCurrent: () => {}, cancelFields: () => {},
  };
}

test("saved Guide fields display 55 without multiplication noise and leave geometry unchanged", () => {
  const before = JSON.stringify(guide);
  const html = renderToStaticMarkup(<DemoGuidePositionFields guide={guide} position={position()} disabled={false} />);
  expect(html).toContain('value="55"');
  expect(html).not.toContain("55.00000000000001");
  expect(JSON.stringify(guide)).toBe(before);
});

test("unapplied precise and invalid coordinate text remains literal in the fields", () => {
  const state = position();
  state.fields = { x: "55.123456789012345", y: "not-a-number" };
  const html = renderToStaticMarkup(<DemoGuidePositionFields guide={guide} position={state} disabled={false} />);
  expect(html).toContain('value="55.123456789012345"');
  expect(html).toContain('value="not-a-number"');
});
