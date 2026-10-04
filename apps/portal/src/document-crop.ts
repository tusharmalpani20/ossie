import {
  drawnRectangle,
  type Rectangle,
  type Point,
} from "./annotation-geometry";
export { documentCropProjection as cropProjection } from "@ossie/shared";

/** A click or collapsed drag must never mean the explicit Remove crop action. */
export function drawnCrop(
  start: Point,
  end: Point,
  original: Rectangle | null,
) {
  return drawnRectangle(start, end) ?? original;
}
