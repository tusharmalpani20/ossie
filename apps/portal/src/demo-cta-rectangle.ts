import { validateDemoCtaRect, type DemoCtaRect } from '@ossie/shared';
import type { ImageBounds, GuidePoint } from './demo-guide-position';
export type DemoCtaRectMode = 'move' | 'resize';
/** Local authoring floor only; native saved rectangles may be smaller. */
export const DEMO_CTA_LOCAL_MIN_SIZE = .01;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
function delta(x: number, y: number) {
    if (![x, y].every(Number.isFinite))
        throw Error('The CTA pointer position is unavailable.');
}
export function moveDemoCtaRect(value: DemoCtaRect, x: number, y: number): DemoCtaRect {
    const rect = validateDemoCtaRect(value);
    delta(x, y);
    return { ...rect, x: clamp(rect.x + x, 0, 1 - rect.width), y: clamp(rect.y + y, 0, 1 - rect.height) };
}
export function resizeDemoCtaRect(value: DemoCtaRect, x: number, y: number): DemoCtaRect {
    const rect = validateDemoCtaRect(value);
    delta(x, y);
    // Keep the top-left anchor fixed. Near an existing source edge, available
    // space can be below 1%; never widen native validation or move that anchor.
    const width = 1 - rect.x, height = 1 - rect.y;
    return { ...rect, width: clamp(rect.width + x, Math.min(DEMO_CTA_LOCAL_MIN_SIZE, width), width), height: clamp(rect.height + y, Math.min(DEMO_CTA_LOCAL_MIN_SIZE, height), height) };
}
export function nudgeDemoCtaRect(rect: DemoCtaRect, mode: DemoCtaRectMode, key: string, precise: boolean): DemoCtaRect | null {
    const step = precise ? .001 : .01;
    const change = key === 'ArrowLeft' ? [-step, 0] : key === 'ArrowRight' ? [step, 0] : key === 'ArrowUp' ? [0, -step] : key === 'ArrowDown' ? [0, step] : null;
    return change ? (mode === 'move' ? moveDemoCtaRect : resizeDemoCtaRect)(rect, change[0]!, change[1]!) : null;
}
/** Display-only 44px hit areas; the exact source outline never uses these bounds. */
export function demoCtaHandlePositions(value: DemoCtaRect, bounds: ImageBounds) {
    const rect = validateDemoCtaRect(value), { width, height } = bounds;
    if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0)
        throw Error('The screenshot bounds are unavailable.');
    const fit = (point: number, size: number) => clamp(point * size - 22, 0, Math.max(0, size - 44));
    const move = { x: fit(rect.x, width), y: fit(rect.y, height) }, resize = { x: fit(rect.x + rect.width, width), y: fit(rect.y + rect.height, height) };
    if (Math.abs(move.x - resize.x) < 44 && Math.abs(move.y - resize.y) < 44) {
        if (width >= 88) {
            const left = clamp((move.x + resize.x) / 2 - 22, 0, width - 88);
            move.x = left;
            resize.x = left + 44;
        }
        else if (height >= 88) {
            const top = clamp((move.y + resize.y) / 2 - 22, 0, height - 88);
            move.y = top;
            resize.y = top + 44;
        }
    }
    return { move: { x: move.x / width, y: move.y / height }, resize: { x: resize.x / width, y: resize.y / height } };
}
/** One immutable source-space gesture; view changes cancel rather than rebase it. */
export class DemoCtaRectGesture {
    private readonly before: DemoCtaRect;
    private readonly bounds: ImageBounds;
    private readonly start: GuidePoint;
    constructor(rect: DemoCtaRect, private readonly mode: DemoCtaRectMode, bounds: ImageBounds, start: GuidePoint) {
        this.before = structuredClone(validateDemoCtaRect(rect));
        this.bounds = { ...bounds };
        this.start = { ...start };
        if (![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0)
            throw Error('The screenshot bounds are unavailable.');
        delta(start.x, start.y);
    }
    update(pointer: GuidePoint) {
        delta(pointer.x, pointer.y);
        const x = (pointer.x - this.start.x) / this.bounds.width, y = (pointer.y - this.start.y) / this.bounds.height;
        return (this.mode === 'move' ? moveDemoCtaRect : resizeDemoCtaRect)(this.before, x, y);
    }
    cancel() { return structuredClone(this.before); }
}
