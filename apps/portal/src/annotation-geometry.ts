export type Rectangle = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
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
