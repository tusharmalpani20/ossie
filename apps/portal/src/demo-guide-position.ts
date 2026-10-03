export type GuidePoint = { x: number; y: number };
export type ImageBounds = { left: number; top: number; width: number; height: number };
const clamp = (value: number) => Math.min(1, Math.max(0, value));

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

export function pointFromPointer(bounds: ImageBounds, clientX: number, clientY: number): GuidePoint {
  if (![clientX, clientY, bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) ||
    bounds.width <= 0 || bounds.height <= 0) throw new Error("The screenshot bounds are unavailable.");
  return { x: clamp((clientX - bounds.left) / bounds.width), y: clamp((clientY - bounds.top) / bounds.height) };
}

/** Preserve the grab offset inside the marker's larger accessible hit target. */
export function dragGuidePoint(bounds: ImageBounds, original: GuidePoint, start: GuidePoint, current: GuidePoint): GuidePoint {
  return pointFromPointer(bounds, bounds.left + original.x * bounds.width + current.x - start.x,
    bounds.top + original.y * bounds.height + current.y - start.y);
}

export function moveGuidePoint(point: GuidePoint, key: string, precise: boolean): GuidePoint | null {
  const amount = precise ? .001 : .01;
  if (key === "ArrowLeft") return { x: clamp(point.x - amount), y: point.y };
  if (key === "ArrowRight") return { x: clamp(point.x + amount), y: point.y };
  if (key === "ArrowUp") return { x: point.x, y: clamp(point.y - amount) };
  if (key === "ArrowDown") return { x: point.x, y: clamp(point.y + amount) };
  return null;
}

export function parseGuidePercent(value: string): number | null {
  if (!value.trim()) return null;
  const percent = Number(value);
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent / 100 : null;
}
