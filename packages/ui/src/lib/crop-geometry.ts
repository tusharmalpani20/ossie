import { drawnRectangle, sourcePoint, adjustRectangle, type Rectangle, type Point, } from "./annotation-geometry";
/** A click or collapsed drag must never mean the explicit Remove crop action. */
export function drawnCrop(start: Point, end: Point, original: Rectangle | null) {
    return drawnRectangle(start, end) ?? original;
}
export type CropCorner = "nw" | "ne" | "sw" | "se";
type Dimensions = {
    width: number;
    height: number;
};
type Bounds = Dimensions & {
    left: number;
    top: number;
};
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
/** Resize the focused corner; crossing its anchor stops at one source pixel. */
export function resizeCropCorner(rect: Rectangle, corner: CropCorner, dx: number, dy: number, minimum: Dimensions): Rectangle {
    const right = rect.x + rect.width, bottom = rect.y + rect.height;
    const west = corner.endsWith("w"), north = corner.startsWith("n");
    // Stored crops may be subpixel: an edge anchor can leave less than one pixel.
    // Keep that anchor and bound the interaction minimum to the available source.
    const minWidth = Math.min(minimum.width, west ? right : 1 - rect.x);
    const minHeight = Math.min(minimum.height, north ? bottom : 1 - rect.y);
    const x = west ? clamp(rect.x + dx, 0, right - minWidth) : rect.x;
    const y = north ? clamp(rect.y + dy, 0, bottom - minHeight) : rect.y;
    return {
        x, y,
        width: west ? right - x : clamp(right + dx, rect.x + minWidth, 1) - rect.x,
        height: north ? bottom - y : clamp(bottom + dy, rect.y + minHeight, 1) - rect.y,
    };
}
/** Spread hit targets independently of the literal outline, including tiny crops. */
export function cropHandlePositions(crop: Rectangle, viewport: Dimensions) {
    function pair(start: number, end: number, size: number): [
        number,
        number
    ] {
        const gap = Math.min(44, size / 2);
        let a = clamp(start, gap / 2, size - gap / 2);
        let b = clamp(end, gap / 2, size - gap / 2);
        if (b - a < gap) {
            a = clamp((a + b - gap) / 2, gap / 2, size - gap * 1.5);
            b = a + gap;
        }
        return [a, b];
    }
    const left = crop.x * viewport.width, right = (crop.x + crop.width) * viewport.width;
    const top = crop.y * viewport.height, bottom = (crop.y + crop.height) * viewport.height;
    const [west, east] = pair(left, right, viewport.width), [north, south] = pair(top, bottom, viewport.height);
    return {
        nw: { x: west, y: north, cornerX: left, cornerY: top },
        ne: { x: east, y: north, cornerX: right, cornerY: top },
        sw: { x: west, y: south, cornerX: left, cornerY: bottom },
        se: { x: east, y: south, cornerX: right, cornerY: bottom },
    };
}
export function beginCropGesture(client: Point, bounds: Bounds, source: Dimensions, src: string, crop: Rectangle | null, kind: "draw" | "move" | CropCorner) {
    return { start: sourcePoint(client, bounds), bounds: { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }, source: { ...source }, src, crop: crop && { ...crop }, kind };
}
export type CropGesture = ReturnType<typeof beginCropGesture>;
/** Undefined requests cancellation: never reinterpret an in-flight gesture after layout/source changes. */
export function updateCropGesture(gesture: CropGesture, client: Point, bounds: Bounds, source: Dimensions, src: string): Rectangle | null | undefined {
    if (src !== gesture.src || source.width !== gesture.source.width || source.height !== gesture.source.height ||
        ["left", "top", "width", "height"].some((key) => bounds[key as keyof Bounds] !== gesture.bounds[key as keyof Bounds]))
        return undefined;
    const next = sourcePoint(client, gesture.bounds);
    if (gesture.kind === "draw")
        return drawnCrop(gesture.start, next, gesture.crop);
    const dx = next.x - gesture.start.x, dy = next.y - gesture.start.y;
    return gesture.kind === "move" ? adjustRectangle(gesture.crop!, dx, dy) : resizeCropCorner(gesture.crop!, gesture.kind, dx, dy, { width: 1 / gesture.source.width, height: 1 / gesture.source.height });
}
