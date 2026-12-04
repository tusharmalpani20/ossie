import { expect, test } from "bun:test";
import { layoutDocumentCallouts } from "./document-callout-layout";

const box = (id: string, x: number, y: number, width: number, height: number) =>
  ({ id, type: "box" as const, x, y, width, height, label: id });

test("places separated labels beside their targets and honors the preferred side", () => {
  const marks = [
    { ...box("one", .25, .25, .10, .10), placement: "right" as const },
    { ...box("two", .65, .65, .10, .10), placement: "left" as const },
  ];
  const layout = layoutDocumentCallouts({ width: 800, height: 400 }, marks, [
    { width: 120, height: 30 }, { width: 120, height: 30 },
  ]);
  expect(layout[0]?.kind).toBe("callout");
  expect(layout[0]?.left).toBeGreaterThan(280);
  expect(layout[1]?.kind).toBe("callout");
  expect(layout[1]!.left + 120).toBeLessThan(520);
});

test("uses spaced numbered markers when full labels cannot fit without obstructing dense targets", () => {
  const marks = [box("one", .04, .16, .92, .28), box("two", .04, .46, .92, .28)];
  const layout = layoutDocumentCallouts({ width: 300, height: 140 }, marks, [
    { width: 170, height: 70 }, { width: 170, height: 70 },
  ]);
  expect(layout.map(item => item?.kind)).toEqual(["number", "number"]);
  expect(layout[1]!.top - layout[0]!.top).toBeGreaterThanOrEqual(22);
});

test("projects marks in a crop, leaves fully cropped marks in the caption, and anchors arrows at their tips", () => {
  const marks = [
    box("outside", .05, .10, .10, .10),
    { id: "tip", type: "arrow" as const, x: .10, y: .10, endX: .5, endY: .5, label: "Tip" },
  ];
  const layout = layoutDocumentCallouts({ width: 400, height: 200 }, marks, [
    { width: 75, height: 30 }, { width: 75, height: 30 },
  ], { x: .25, y: .25, width: .50, height: .50 });
  expect(layout[0]).toBeNull();
  expect(layout[1]).toMatchObject({ kind: "callout", anchor: { x: 200, y: 100 } });
});

test("a neighboring callout avoids an arrow shaft as well as its tip", () => {
  const marks = [
    { ...box("one", .20, .46, .10, .08), placement: "right" as const },
    { id: "arrow", type: "arrow" as const, x: .45, y: .49, endX: .78, endY: .57, label: "Arrow" },
  ];
  const layout = layoutDocumentCallouts({ width: 800, height: 400 }, marks, [
    { width: 140, height: 30 }, { width: 90, height: 30 },
  ]);
  expect(layout[0]?.kind).toBe("callout");
  expect(layout[0]?.left).not.toBe(252);
});
