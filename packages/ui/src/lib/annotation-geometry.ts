import type { DocumentAnnotation, DocumentArrow, DocumentCrop } from "@ossie/shared";
export type Rectangle = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type AnnotationImageDimensions = { width: number; height: number };
function validImageDimensions(value: AnnotationImageDimensions) {
  return [value.width, value.height].every(
    (dimension) => Number.isInteger(dimension) && dimension > 0 && dimension <= 32768,
  );
}
/** A preview changes image resolution, never the original coordinate system. */
export function annotationImageMatchesSource(
  source: AnnotationImageDimensions,
  loaded: AnnotationImageDimensions,
  preview?: AnnotationImageDimensions,
): boolean {
  const expected = preview ?? source;
  if (
    !validImageDimensions(source) || !validImageDimensions(expected) ||
    !validImageDimensions(loaded) || loaded.width !== expected.width ||
    loaded.height !== expected.height
  ) return false;
  if (!preview) return true;
  if (preview.width > source.width || preview.height > source.height) return false;
  // Fit-inside resizing rounds one output axis to the nearest whole pixel.
  // Cross multiplication permits that half-pixel rounding, not arbitrary stretch.
  return Math.abs(preview.width * source.height - preview.height * source.width) <=
    Math.max(source.width, source.height) / 2;
}
const bound = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
export function drawnRectangle(start: Point, end: Point): Rectangle | null {
  const x = Math.min(bound(start.x), bound(end.x)),
    y = Math.min(bound(start.y), bound(end.y));
  const width = Math.max(bound(start.x), bound(end.x)) - x,
    height = Math.max(bound(start.y), bound(end.y)) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}
export function adjustRectangle(
  rectangle: Rectangle,
  dx: number,
  dy: number,
  resize = false,
  minimum = { width: 0.000001, height: 0.000001 },
): Rectangle {
  return resize
    ? {
        ...rectangle,
        width: bound(rectangle.width + dx, minimum.width, 1 - rectangle.x),
        height: bound(rectangle.height + dy, minimum.height, 1 - rectangle.y),
      }
    : {
        ...rectangle,
        x: bound(rectangle.x + dx, 0, 1 - rectangle.width),
        y: bound(rectangle.y + dy, 0, 1 - rectangle.height),
      };
}
export function sourcePoint(
  client: Point,
  bounds: { left: number; top: number; width: number; height: number },
): Point {
  return {
    x: bound((client.x - bounds.left) / bounds.width),
    y: bound((client.y - bounds.top) / bounds.height),
  };
}
export type ArrowPoints = Point & { endX: number; endY: number };
export function visibleAnnotationArrowMidpoint(arrow: DocumentArrow, crop?: DocumentCrop): Point | null {
  const direction = { x: arrow.endX - arrow.x, y: arrow.endY - arrow.y };
  let from = 0, to = 1;
  if (crop) for (const axis of ["x", "y"] as const) {
    const minimum = crop[axis], maximum = minimum + (axis === "x" ? crop.width : crop.height);
    const start = arrow[axis], delta = direction[axis];
    if (!delta) {
      if (start < minimum || start > maximum) return null;
      continue;
    }
    const first = (minimum - start) / delta, last = (maximum - start) / delta;
    from = Math.max(from, Math.min(first, last));
    to = Math.min(to, Math.max(first, last));
    if (from >= to) return null;
  }
  const middle = (from + to) / 2;
  return { x: arrow.x + direction.x * middle, y: arrow.y + direction.y * middle };
}
export function annotationIntersectsCrop(mark: DocumentAnnotation, crop?: DocumentCrop): boolean {
  if (!crop) return true;
  if (mark.type === "arrow") return !!visibleAnnotationArrowMidpoint(mark, crop);
  return mark.x < crop.x + crop.width && mark.x + mark.width > crop.x
    && mark.y < crop.y + crop.height && mark.y + mark.height > crop.y;
}
export function drawnArrow(start: Point, end: Point): ArrowPoints | null {
  const arrow = {
    x: bound(start.x),
    y: bound(start.y),
    endX: bound(end.x),
    endY: bound(end.y),
  };
  return arrow.x === arrow.endX && arrow.y === arrow.endY ? null : arrow;
}
export function adjustArrow<T extends ArrowPoints>(
  arrow: T,
  dx: number,
  dy: number,
  endpoint: "start" | "end" | null = null,
): T {
  let next: T;
  if (endpoint === "start")
    next = { ...arrow, x: bound(arrow.x + dx), y: bound(arrow.y + dy) };
  else if (endpoint === "end")
    next = {
      ...arrow,
      endX: bound(arrow.endX + dx),
      endY: bound(arrow.endY + dy),
    };
  else {
    const x = bound(
      dx,
      -Math.min(arrow.x, arrow.endX),
      1 - Math.max(arrow.x, arrow.endX),
    );
    const y = bound(
      dy,
      -Math.min(arrow.y, arrow.endY),
      1 - Math.max(arrow.y, arrow.endY),
    );
    next = {
      ...arrow,
      x: arrow.x + x,
      y: arrow.y + y,
      endX: arrow.endX + x,
      endY: arrow.endY + y,
    };
  }
  return next.x === next.endX && next.y === next.endY ? arrow : next;
}
export { displayedDocumentArrow as displayedArrow } from "@ossie/shared";

export type MarkAdjustment = "move" | "resize" | "start" | "end";
export function adjustAnnotation(
  mark: DocumentAnnotation,
  dx: number,
  dy: number,
  adjustment: MarkAdjustment,
  source: { width: number; height: number },
): DocumentAnnotation {
  if (mark.type === "arrow")
    return adjustArrow(
      mark,
      dx,
      dy,
      adjustment === "start"
        ? "start"
        : adjustment === "end" || adjustment === "resize"
          ? "end"
          : null,
    );
  return {
    ...mark,
    ...adjustRectangle(
      mark,
      dx,
      dy,
      adjustment === "resize" || adjustment === "end",
      { width: 1 / source.width, height: 1 / source.height },
    ),
  };
}
