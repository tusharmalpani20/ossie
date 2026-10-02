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
