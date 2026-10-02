import {
  drawnRectangle,
  type Rectangle,
  type Point,
} from "./annotation-geometry";
/** Bound display arithmetic only; the persisted source geometry is never rounded. */
export function cropProjection(
  source: { width: number; height: number },
  crop: Rectangle,
) {
  const values = {
    aspectRatio: (source.width * crop.width) / (source.height * crop.height),
    width: 100 / crop.width,
    height: 100 / crop.height,
    left: (-100 * crop.x) / crop.width,
    top: (-100 * crop.y) / crop.height,
  };
  if (
    Object.values(values).some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 1e12,
    ) ||
    values.aspectRatio < 1e-12
  )
    return null;
  return {
    aspectRatio: values.aspectRatio,
    width: `${values.width}%`,
    height: `${values.height}%`,
    left: `${values.left}%`,
    top: `${values.top}%`,
  };
}

/** A click or collapsed drag must never mean the explicit Remove crop action. */
export function drawnCrop(
  start: Point,
  end: Point,
  original: Rectangle | null,
) {
  return drawnRectangle(start, end) ?? original;
}
