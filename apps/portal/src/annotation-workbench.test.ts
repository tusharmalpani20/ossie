import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DocumentAnnotation } from "@ossie/shared";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { AnnotationStage } from "./annotation-stage";
import { AnnotationInspector } from "./AnnotationInspector";
import { expect, test } from "bun:test";
import {
  adjustRectangle,
  drawnArrow,
  adjustArrow,
  displayedArrow,
  drawnRectangle,
  sourcePoint,
  visibleAnnotationArrowMidpoint,
} from "./annotation-geometry";
import { AnnotationHistory } from "./annotation-history";

test("the inline strip shows the chosen color, placement and an editable label without a separate card", () => {
  const mark: DocumentAnnotation = {
    id: "box", type: "box", label: "Sign in", x: .1, y: .2, width: .2, height: .1,
    color: "highlight", placement: "right",
  };
  const noop = () => {};
  function inspect(selected: DocumentAnnotation) {
    return renderToStaticMarkup(createElement(AnnotationInspector, {
      selected, value: { decorative: false, altText: "Account menu", annotations: [selected] },
      compact: true, disabled: false, errors: {}, labelRef: { current: null }, altRef: { current: null },
      onNudge: noop, onBegin: noop, onCommit: noop, onChange: noop, onRemove: noop,
    }));
  }
  const markup = inspect(mark);
  const active = markup.match(/<button[^>]*aria-pressed="true"[^>]*>/g);
  expect(active).toHaveLength(1);
  expect(active?.[0]).toContain('aria-label="Use highlight color"');
  expect(markup).toContain('aria-label="Callout placement · Place callout to the right"');
  expect(markup).toContain('aria-label="Box label"');
  expect(markup).toContain('aria-label="Remove Box"');
  expect(markup).not.toContain("workspace-card");
  expect(markup).not.toContain(">Box 1<");
  expect(markup).not.toContain('role="combobox"');
  const blur = inspect({ type: "blur", id: "blur", label: "Order", x: .1, y: .2, width: .2, height: .1 });
  expect(blur).not.toContain("Annotation color");
  expect(blur).not.toContain("Callout placement");
});

test("the inline crop omits hidden mark controls and keeps intersecting arrows keyboard reachable", () => {
  const crop = { x: .1, y: .2, width: .25, height: .35 };
  const arrow = { id: "crossing", type: "arrow", x: .05, y: .3, endX: .85, endY: .3, label: "Crossing arrow" } as const;
  const annotations: DocumentAnnotation[] = [
    { id: "hidden", type: "box", x: .75, y: .2, width: .1, height: .25, label: "Fully cropped box" },
    arrow,
  ];
  expect(visibleAnnotationArrowMidpoint(arrow, crop)?.x).toBeCloseTo(.225);
  const noop = () => {};
  const markup = renderToStaticMarkup(createElement(AnnotationStage, {
    tool: "box", onTool: noop, src: "/screenshot", altText: "Screenshot", annotations,
    selected: arrow.id, onSelect: noop, onChange: noop, onBegin: noop, onCommit: noop,
    onCancel: noop, disabled: false, source: { width: 800, height: 400 }, onLoaded: noop,
    onFailed: noop, inline: { drawing: false, crop },
  }));
  expect(markup).toContain("Move Arrow.");
  expect(markup).not.toContain("Fully cropped box");
  expect(markup).not.toContain("Adjust Arrow 2");
  expect(markup).not.toContain("Fit image");
});
test("reverse drawing and source-pixel moves/resizes remain bounded independently of zoom", () => {
  expect(drawnRectangle({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.1 })).toEqual({
    x: 0.2,
    y: 0.1,
    width: 0.6000000000000001,
    height: 0.5,
  });
  expect(drawnRectangle({ x: 0.2, y: 0.2 }, { x: 0.2, y: 0.5 })).toBeNull();
  expect(
    sourcePoint(
      { x: 250, y: 150 },
      { left: 50, top: 50, width: 400, height: 200 },
    ),
  ).toEqual({ x: 0.5, y: 0.5 });
  expect(
    sourcePoint(
      { x: 450, y: 250 },
      { left: 50, top: 50, width: 800, height: 400 },
    ),
  ).toEqual({ x: 0.5, y: 0.5 });
  expect(
    adjustRectangle({ x: 0.8, y: 0.8, width: 0.2, height: 0.2 }, 0.1, 0.1),
  ).toEqual({ x: 0.8, y: 0.8, width: 0.2, height: 0.2 });
  expect(
    adjustRectangle(
      { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
      -0.4,
      -0.4,
      true,
      { width: 1 / 800, height: 1 / 600 },
    ),
  ).toEqual({ x: 0.1, y: 0.1, width: 1 / 800, height: 1 / 600 });
});
test("one drag is one staged Undo action, a divergent edit drops Redo, retention is100", () => {
  const history = new AnnotationHistory({ x: 0, alt: "original" });
  history.begin();
  history.change({ x: 1, alt: "original" });
  history.change({ x: 2, alt: "original" });
  history.commit();
  expect(history.undoCount).toBe(1);
  history.undo();
  expect(history.value).toEqual({ x: 0, alt: "original" });
  history.redo();
  expect(history.value.x).toBe(2);
  history.undo();
  history.begin();
  history.change({ x: 3, alt: "changed" });
  history.commit();
  expect(history.redoCount).toBe(0);
  for (let i = 0; i < 110; i++) {
    history.begin();
    history.change({ x: i + 4, alt: "changed" });
    history.commit();
  }
  history.begin();
  history.change({ x: 999, alt: "active" });
  expect(history.undoCount).toBe(100);
  history.cancel();
  expect(history.undoCount).toBe(100);
  for (let i = 0; i < 100; i++) history.undo();
  expect(history.value.x).toBe(13);
});

test("mixed marks preserve kind and array order in the saved screenshot renderer", () => {
  const marks: DocumentAnnotation[] = [
    {
      id: "01M3XCHYABZKBWQS08VDFWX74P",
      type: "highlight",
      x: 0.1,
      y: 0.1,
      width: 0.2,
      height: 0.2,
      label: "Highlighted entry",
    },
    {
      id: "01M3XCHYABZKBWQS08VDFWX74Q",
      type: "box",
      x: 0.5,
      y: 0.5,
      width: 0.3,
      height: 0.3,
      label: "Outlined details",
    },
    {
      id: "01M3XCHYABZKBWQS08VDFWX74R",
      type: "arrow",
      x: 0.8,
      y: 0.8,
      endX: 0.2,
      endY: 0.2,
      label: "Follow this direction",
    },
    {
      id: "01M3XCHYABZKBWQS08VDFWX74S",
      type: "blur",
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.4,
      label: "Appearance softening",
    },
  ];
  const rendered = renderToStaticMarkup(
    createElement(DocumentAnnotatedImage, {
      src: "/protected-original",
      altText: "Workflow",
      annotations: marks,
    }),
  );
  expect(rendered).toContain('class="document-highlight"');
  expect(rendered).toContain('class="document-box"');
  expect(rendered).toContain('class="document-arrow-line"');
  expect(rendered).toContain("Arrow 3:");
  expect(rendered).toContain("Blur 4:");
  expect(rendered.indexOf('class="document-arrow-line"')).toBeLessThan(
    rendered.indexOf('class="document-blur"'),
  );
  expect(rendered.indexOf("Highlight 1:")).toBeLessThan(
    rendered.indexOf("Box 2:"),
  );
});

test("directed drawing preserves reverse/horizontal/vertical endpoints and bounded adjustments never collapse a line", () => {
  expect(drawnArrow({ x: 0.8, y: 0.7 }, { x: 0.2, y: 0.1 })).toEqual({
    x: 0.8,
    y: 0.7,
    endX: 0.2,
    endY: 0.1,
  });
  expect(drawnArrow({ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.3 })).toEqual({
    x: 0.2,
    y: 0.3,
    endX: 0.7,
    endY: 0.3,
  });
  expect(drawnArrow({ x: 0.2, y: 0.3 }, { x: 0.2, y: 0.7 })).toEqual({
    x: 0.2,
    y: 0.3,
    endX: 0.2,
    endY: 0.7,
  });
  expect(drawnArrow({ x: 0.2, y: 0.3 }, { x: 0.2, y: 0.3 })).toBeNull();
  const arrow = { x: 0.8, y: 0.8, endX: 0.2, endY: 0.2 };
  const moved = adjustArrow(arrow, 0.5, -0.5);
  expect(moved.x).toBe(1);
  expect(moved.endX).toBeCloseTo(0.4);
  expect(moved.y).toBeCloseTo(0.6);
  expect(moved.endY).toBe(0);
  expect(adjustArrow(arrow, 0.6, 0.6, "end")).toBe(arrow);
  const end = adjustArrow(arrow, 1 / 800, 0, "end");
  expect(end.x).toBe(0.8);
  expect(end.y).toBe(0.8);
  expect(end.endX).toBeCloseTo(0.20125);
  expect(end.endY).toBe(0.2);
  const start = adjustArrow(arrow, -1 / 800, 0, "start");
  expect(start.x).toBeCloseTo(0.79875);
  expect(start.endX).toBe(0.2);
  const history = new AnnotationHistory(arrow);
  history.begin();
  history.change(adjustArrow(history.value, 1 / 800, 0));
  history.change(adjustArrow(history.value, 1 / 800, 0));
  history.commit();
  expect(history.undoCount).toBe(1);
  const saved = { ...history.value };
  history.undo();
  expect(history.value).toEqual(arrow);
  history.redo();
  expect(history.value).toEqual(saved);
});
test("display-only Arrow heads follow independently known directions on non-square viewports", () => {
  const horizontal = displayedArrow(
    { x: 0.1, y: 0.5, endX: 0.9, endY: 0.5 },
    { width: 200, height: 100 },
  );
  expect(horizontal).toEqual({
    start: { x: 20, y: 50 },
    end: { x: 180, y: 50 },
    head: [
      { x: 180, y: 50 },
      { x: 168, y: 55 },
      { x: 168, y: 45 },
    ],
  });
  const reverse = displayedArrow(
    { x: 0.9, y: 0.5, endX: 0.1, endY: 0.5 },
    { width: 200, height: 100 },
  );
  expect(reverse.head).toEqual([
    { x: 20, y: 50 },
    { x: 32, y: 45 },
    { x: 32, y: 55 },
  ]);
  const diagonal = displayedArrow(
    { x: 0, y: 0, endX: 0.1, endY: 0.4 },
    { width: 300, height: 100 },
  );
  expect(diagonal.end).toEqual({ x: 30, y: 40 });
  expect(diagonal.head[1]!.x).toBeCloseTo(18.8);
  expect(diagonal.head[1]!.y).toBeCloseTo(33.4);
  expect(diagonal.head[2]!.x).toBeCloseTo(26.8);
  expect(diagonal.head[2]!.y).toBeCloseTo(27.4);
  const short = displayedArrow(
    { x: 0, y: 0.5, endX: 0.01, endY: 0.5 },
    { width: 200, height: 100 },
  );
  expect(short.head).toEqual([
    { x: 2, y: 50 },
    { x: 1, y: 50.5 },
    { x: 1, y: 49.5 },
  ]);
});

test("visual Blur reuses the protected original with per-preview filters and post-filter clips, without a redaction claim", () => {
  const marks: DocumentAnnotation[] = [
    {
      id: "01M3XCHYABZKBWQS08VDFWX74S",
      type: "blur",
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.4,
      label: "Appearance softening",
    },
  ];
  const src = "/api/projects/project/media/source/original";
  const rendered = renderToStaticMarkup(
    createElement(
      "div",
      null,
      createElement(DocumentAnnotatedImage, {
        src,
        altText: "Workflow",
        annotations: marks,
      }),
      createElement(DocumentAnnotatedImage, {
        src,
        altText: "Earlier workflow",
        annotations: marks,
      }),
    ),
  );
  expect(rendered).toContain(
    "Blur changes appearance only. The original screenshot still contains these pixels.",
  );
  expect(rendered).toContain("Blur 1:");
  const filters = [...rendered.matchAll(/<filter id="([^"]+)"/g)].map(
    (match) => match[1],
  );
  const clips = [...rendered.matchAll(/<clipPath id="([^"]+)"/g)].map(
    (match) => match[1],
  );
  expect(filters).toHaveLength(2);
  expect(new Set(filters).size).toBe(2);
  expect(clips).toHaveLength(2);
  expect(new Set(clips).size).toBe(2);
  expect(
    rendered.match(
      /<image[^>]*href="\/api\/projects\/project\/media\/source\/original"/g,
    ),
  ).toHaveLength(2);
  expect(rendered).toContain('stdDeviation="0.008 0.008"');
  expect(rendered).toMatch(
    /<g[^>]*clip-path="url\(#[^)]+\)"[^>]*><image[^>]*filter="url\(#[^)]+\)"/,
  );
});
