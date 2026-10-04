/** Arrowhead distances are display pixels, not normalized units on a non-square image. */
export function displayedDocumentArrow(
  arrow: { x:number; y:number; endX:number; endY:number },
  viewport: { width: number; height: number },
) {
  const start = { x: arrow.x * viewport.width, y: arrow.y * viewport.height },
    end = { x: arrow.endX * viewport.width, y: arrow.endY * viewport.height };
  const dx = end.x - start.x,
    dy = end.y - start.y,
    length = Math.hypot(dx, dy);
  if (!length) return { start, end, head: [end, end, end] };
  const ux = dx / length,
    uy = dy / length,
    headLength = Math.min(12, length / 2),
    halfWidth = Math.min(5, length / 4);
  const base = { x: end.x - ux * headLength, y: end.y - uy * headLength };
  return {
    start,
    end,
    head: [
      end,
      { x: base.x - uy * halfWidth, y: base.y + ux * halfWidth },
      { x: base.x + uy * halfWidth, y: base.y - ux * halfWidth },
    ],
  };
}

/** Bound display arithmetic only; the persisted source geometry is never rounded. */
export function documentCropProjection(
  source: { width: number; height: number },
  crop: {x:number; y:number; width:number; height:number},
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

