export type GuidePoint = { x: number; y: number };
export type ImageBounds = { left: number; top: number; width: number; height: number };
export type SourceViewport = { x: number; y: number; width: number; height: number };
const fullSource: SourceViewport = { x: 0, y: 0, width: 1, height: 1 };
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function viewportBounds(viewport: SourceViewport) {
  if (![viewport.x, viewport.y, viewport.width, viewport.height].every(Number.isFinite) || viewport.x < 0 || viewport.y < 0 || viewport.x >= 1 || viewport.y >= 1 ||
    viewport.width <= 0 || viewport.height <= 0 || viewport.x + viewport.width > 1 || viewport.y + viewport.height > 1)
    throw new Error("The screenshot viewport is unavailable.");
  return { left: viewport.x, top: viewport.y, right: viewport.x + viewport.width, bottom: viewport.y + viewport.height };
}

/** Project source coordinates without deciding how an excluded target is handled. */
export function projectGuidePoint(point: GuidePoint, viewport: SourceViewport = fullSource): GuidePoint {
  viewportBounds(viewport);
  if (![point.x, point.y].every(Number.isFinite) || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1)
    throw new Error("The Guide point is unavailable.");
  const result = { x: (point.x - viewport.x) / viewport.width, y: (point.y - viewport.y) / viewport.height };
  if (Object.values(result).some(value => !Number.isFinite(value) || Math.abs(value) > 1e12))
    throw new Error("The screenshot viewport is unavailable.");
  // Outside values stay outside. Clamping here would silently move stored targets in presentation.
  return result;
}

/** Object-fit contain may letterbox; pointer coordinates belong to source pixels. */
export function displayedImageBounds(rect: ImageBounds, width: number, height: number): ImageBounds {
  if (![rect.left, rect.top, rect.width, rect.height, width, height].every(Number.isFinite) ||
    rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0)
    throw new Error("The screenshot bounds are unavailable.");
  const scale = Math.min(rect.width / width, rect.height / height);
  const displayedWidth = width * scale, displayedHeight = height * scale;
  return { left: rect.left + (rect.width - displayedWidth) / 2,
    top: rect.top + (rect.height - displayedHeight) / 2, width: displayedWidth, height: displayedHeight };
}

export function pointFromPointer(bounds: ImageBounds, clientX: number, clientY: number, viewport: SourceViewport = fullSource): GuidePoint {
  viewportBounds(viewport);
  if (![clientX, clientY, bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) ||
    bounds.width <= 0 || bounds.height <= 0) throw new Error("The screenshot bounds are unavailable.");
  // Display bounds describe the visible viewport; stored coordinates still describe the full original.
  return { x: viewport.x + clamp((clientX - bounds.left) / bounds.width) * viewport.width,
    y: viewport.y + clamp((clientY - bounds.top) / bounds.height) * viewport.height };
}

/** Preserve the grab offset inside the marker's larger accessible hit target. */
export function dragGuidePoint(bounds: ImageBounds, original: GuidePoint, start: GuidePoint, current: GuidePoint, viewport: SourceViewport = fullSource): GuidePoint {
  viewportBounds(viewport);
  const point = pointFromPointer(bounds, bounds.left + (original.x - viewport.x) / viewport.width * bounds.width + current.x - start.x,
    bounds.top + (original.y - viewport.y) / viewport.height * bounds.height + current.y - start.y, viewport);
  // A click can emit pointermove at the same coordinates. Avoid round-trip
  // floating-point noise turning selection into a position change.
  return { x: current.x === start.x ? original.x : point.x, y: current.y === start.y ? original.y : point.y };
}

export function moveGuidePoint(point: GuidePoint, key: string, precise: boolean, viewport: SourceViewport = fullSource): GuidePoint | null {
  const edges = viewportBounds(viewport);
  const boundedX = (value: number) => Math.min(edges.right, Math.max(edges.left, value));
  const boundedY = (value: number) => Math.min(edges.bottom, Math.max(edges.top, value));
  const amount = precise ? .001 : .01;
  if (key === "ArrowLeft") return { x: boundedX(point.x - amount), y: point.y };
  if (key === "ArrowRight") return { x: boundedX(point.x + amount), y: point.y };
  if (key === "ArrowUp") return { x: point.x, y: boundedY(point.y - amount) };
  if (key === "ArrowDown") return { x: point.x, y: boundedY(point.y + amount) };
  return null;
}

/** Shorten only when the percentage parses back to the exact source coordinate. */
export function formatGuidePercent(value: number): string {
  const percent = value * 100;
  for (let precision = 1; precision <= 17; precision++) {
    const text = String(Number(percent.toPrecision(precision)));
    if (Number(text) / 100 === value) return text;
  }
  return String(percent);
}

export function parseGuidePercent(value: string, original?: number): number | null {
  if (!value.trim()) return null;
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  // Multiplication/division by 100 cannot round-trip every double. An untouched
  // axis keeps its reviewed value when the other coordinate is edited.
  return original !== undefined && value.trim() === formatGuidePercent(original) ? original : percent / 100;
}
