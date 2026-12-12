import { expect, test } from "bun:test";
import { documentNoteDetails, layoutDocumentCallouts, layoutReaderNotes } from "./document-callout-layout";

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

test("the reader keeps inline notes for adjacent rows when both labels fit", () => {
  const marks = [box("upper", .05, .4, .9, .1), box("lower", .05, .5, .9, .1)];
  const sizes = marks.map(() => ({ width: 130, height: 32 }));
  const wide = layoutReaderNotes({ width: 800, height: 400 }, marks, sizes);
  expect(wide.right).toBe(0);
  expect(wide.markers).toEqual([]);
  expect(wide.positions[0]!.top + 32).toBeLessThan(160);
  expect(wide.positions[1]!.top).toBeGreaterThan(240);
  const narrow = layoutReaderNotes({ width: 300, height: 105 }, marks, sizes);
  expect(narrow.markers.map(marker => marker.index)).toEqual([0, 1]);
  expect(narrow.positions).toEqual([null, null]);
});

test("reader markers align with crowded rows in visual order, independent of drawing order", () => {
  const marks = [box("third", .03, .44, .92, .08), box("first", .04, .28, .92, .08), box("second", .05, .36, .92, .08)];
  const sizes = marks.map(() => ({ width: 180, height: 45 }));
  const frame = { width: 810, height: 264 };
  const { markers, right, positions } = layoutReaderNotes(frame, marks, sizes);
  expect(positions).toEqual([null, null, null]);
  expect(markers.map(marker => marker.index)).toEqual([1, 2, 0]);
  const height = frame.height * (frame.width - right) / frame.width;
  for (const { index, left, top, size } of markers) {
    expect(left).toBeGreaterThanOrEqual(frame.width - right);
    expect(top + size / 2).toBeCloseTo((marks[index]!.y + .04) * height, 1);
  }
});

test("hidden readers wait for a size and cropped-out notes never cause numbering", () => {
  const marks = [box("hidden", .02, .02, .04, .04), box("visible", .4, .4, .1, .1)];
  const sizes = [{ width: 200, height: 500 }, { width: 60, height: 30 }];
  const crop = { x: .25, y: .25, width: .5, height: .5 };
  expect(layoutReaderNotes({ width: 0, height: 0 }, marks, sizes).markers).toEqual([]);
  const result = layoutReaderNotes({ width: 500, height: 250 }, marks, sizes, crop);
  expect(result.markers).toEqual([]);
  expect(result.positions[0]).toBeNull();
  expect(result.positions[1]?.kind).toBe("callout");
});

test("a clipped arrow with its tip offscreen still has a marker on the visible screenshot", () => {
  const mark = { id: "tip", type: "arrow" as const, x: .05, y: .4, endX: .95, endY: .4, label: "Line" };
  const result = layoutReaderNotes({ width: 320, height: 120 }, [mark], [{ width: 60, height: 25 }],
    { x: .25, y: .25, width: .5, height: .5 });
  expect(result.markers).toHaveLength(1);
  expect(result.markers[0]!.top).toBeGreaterThanOrEqual(0);
  expect(result.markers[0]!.left).toBeLessThan(320);
});

test("narrow or long export notes fall back to cropped details in visual order", () => {
  const marks = [box("second", .04, .46, .92, .28), box("first", .04, .16, .92, .28)];
  for (const column of [false, true]) {
    const layout = layoutDocumentCallouts({ width: 300, height: 140 }, marks, [
      { width: 170, height: 174 }, { width: 170, height: 70 },
    ], undefined, column);
    expect(layout).toEqual([null, null]);
  }
  const details = documentNoteDetails(marks, { width: 1000, height: 500 });
  expect(details.map(detail => detail.index)).toEqual([1, 0]);
  expect(details[0]!.viewBox?.split(" ").map(value => Math.round(Number(value)))).toEqual([40, 80, 920, 140]);
});

test("detail strips cannot reveal pixels outside the crop or behind a blur", () => {
  const marks = [box("first", .1, .2, .8, .1), box("second", .1, .31, .8, .1)];
  const crop = { x: .25, y: .22, width: .5, height: .5 };
  const dimensions = { width: 1000, height: 500 };
  const details = documentNoteDetails(marks, dimensions, crop);
  expect(details[0]!.viewBox?.split(" ").map(value => Math.round(Number(value)))).toEqual([250, 110, 500, 40]);
  const blurred = documentNoteDetails([...marks, { ...marks[0]!, type: "blur" }], dimensions, crop);
  expect(blurred.every(detail => !detail.viewBox)).toBe(true);
});

test("arrows with clipped ends and a visible shaft are still inside the crop", () => {
  const arrow = { id: "a", type: "arrow" as const, x: .1, y: .5, endX: .9, endY: .5, label: "Visible" };
  const marks = [arrow, { ...arrow, id: "b", y: .05, endY: .05, label: "Hidden" }];
  const details = documentNoteDetails(marks, { width: 700, height: 500 }, { x: .25, y: .25, width: .5, height: .5 });
  expect(details.map(detail => detail.outside)).toEqual([false, true]);
});

test("adjacent rows and the confirmation share ordered notes at reader and print sizes", () => {
  const marks = [
    box("item", .03, .29, .935, .075),
    box("crate", .02, .365, .925, .075),
    box("third", .01, .44, .925, .075),
    box("confirmation", .59, .70, .37, .14),
  ].reverse();
  for (const width of [400, 600]) {
    const stage = { width, height: width * .328 };
    const sizes = marks.map((_, i) => ({ width: 175, height: i % 2 ? 50 : 32 }));
    const layout = layoutDocumentCallouts(stage, marks, sizes, undefined, true);
    for (const [index, note] of layout.entries()) {
      const mark = marks[index]!;
      expect(note).toMatchObject({ kind: "row", left: width + 24, width: 175 });
      expect(note!.anchor!.y).toBeCloseTo((mark.y + mark.height / 2) * stage.height);
      expect(note!.via).toEqual({ x: width, y: note!.anchor!.y });
      expect(note!.edge!.x).toBe(note!.left);
      if (index) expect(note!.top + note!.height).toBeLessThan(layout[index - 1]!.top);
    }
  }
});

test("row connectors never cross a vertical arrow, even when its tip is outside the row", () => {
  const marks = [
    box("one", .02, .2, .70, .08), box("two", .02, .29, .70, .08),
    { id: "arr", type: "arrow" as const, label: "arrow", x: .85, y: .1, endX: .85, endY: .85 },
  ];
  const layout = layoutDocumentCallouts({ width: 800, height: 400 }, marks,
    marks.map(() => ({ width: 180, height: 35 })), undefined, true);
  expect(layout.slice(0, 2)).toEqual([null, null]);
  expect(layout[2]?.kind).toBe("row");
});

test("ordinary callout connectors also avoid arrow shafts", () => {
  const marks = [
    { ...box("one", .22, .43, .18, .14), placement: "right" as const },
    { id: "arr", type: "arrow" as const, label: "arrow", x: .4075, y: .1, endX: .4075, endY: .85 },
  ];
  const [first] = layoutDocumentCallouts({ width: 800, height: 400 }, marks, marks.map(() => ({ width: 80, height: 22 })));
  expect(first?.kind).toBe("callout");
  expect(first?.left).not.toBe(332);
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
