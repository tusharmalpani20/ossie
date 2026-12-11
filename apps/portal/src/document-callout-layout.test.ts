import { expect, test } from "bun:test";
import { documentCalloutGutter, layoutDocumentCallouts } from "./document-callout-layout";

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

test("gives every visible narrow row a matching number, even when only the screenshot edge is clear", () => {
  const marks = Array.from({ length: 6 }, (_, index) =>
    box(String(index), .02, .07 + index * .13, .96, .13));
  for (const stage of [{ width: 300, height: 110 }, { width: 800, height: 293 }]) {
    const layout = layoutDocumentCallouts(stage, marks, marks.map(() => ({ width: 170, height: 70 })));
    layout.forEach((item, index) => {
      const mark = marks[index]!;
      expect(item).toMatchObject({ kind: "number", left: stage.width + 16, width: 18 });
      expect(item!.anchor!.y).toBeCloseTo((mark.y + mark.height / 2) * stage.height);
      expect(item!.via).toEqual({ x: stage.width, y: item!.anchor!.y });
      expect(item!.edge!.x).toBe(item!.left);
      if (index) expect(item!.top).toBeGreaterThan(layout[index - 1]!.top + 18);
    });
    if (stage.width === 300) expect(documentCalloutGutter(stage.height, layout)).toBeGreaterThan(0);
  }
});

test("neighboring rows use the same markers at reader and print sizes while an isolated callout stays clear", () => {
  const marks = [
    box("item", .03, .29, .935, .075),
    box("crate", .02, .365, .925, .075),
    box("third", .01, .44, .925, .075),
    box("confirmation", .59, .70, .37, .14),
  ];
  for (const width of [600, 900]) {
    const stage = { width, height: width * .328 };
    const layout = layoutDocumentCallouts(stage, marks, marks.map(() => ({ width: 175, height: 32 })));
    expect(layout.map(item => item?.kind)).toEqual(["number", "number", "number", "callout"]);
    for (const row of layout.slice(0, 3)) {
      expect(row!.anchor!.y).toBeLessThan(layout[3]!.top);
      expect(row!.via!.x).toBe(stage.width);
    }
  }
});

test("reads browser DOMRect dimensions when checking callout collisions", () => {
  const marks = [
    { ...box("one", .2, .35, .2, .15), placement: "right" as const },
    box("two", .45, .35, .12, .15),
  ];
  // DOMRect width and height are prototype getters rather than own values.
  const size = Object.create({ width: 90, height: 28 });
  const [first] = layoutDocumentCallouts({ width: 400, height: 200 }, marks, [size, size]);
  expect(first).toMatchObject({ kind: "callout", width: 90, height: 28 });
  expect(first?.left).not.toBe(172);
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
