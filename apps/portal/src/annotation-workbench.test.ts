import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DocumentAnnotation } from "@ossie/shared";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { expect, test } from "bun:test";
import {
  adjustRectangle,
  drawnRectangle,
  sourcePoint,
} from "./annotation-geometry";
import { AnnotationHistory } from "./annotation-history";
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
  expect(rendered.indexOf("Highlight 1:")).toBeLessThan(
    rendered.indexOf("Box 2:"),
  );
});
