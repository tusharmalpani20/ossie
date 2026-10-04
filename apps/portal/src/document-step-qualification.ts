type Bounds = { left: number; top: number; right: number; bottom: number };

/** Use the complete Step height, rather than only its screenshot or clipped viewport. */
export function documentStepHalfVisible(bounds: Bounds, clip: Bounds): boolean {
    const height = bounds.bottom - bounds.top;
    const visibleHeight = Math.max(0, Math.min(bounds.bottom, clip.bottom) - Math.max(bounds.top, clip.top));
    const visibleWidth = Math.min(bounds.right, clip.right) - Math.max(bounds.left, clip.left);
    return height > 0 && visibleWidth > 0 && visibleHeight >= height / 2;
}

/** Pending exposure resets on interruption; reached IDs last for this reader mount. */
export class DocumentStepQualification {
    private readonly started = new Map<string, number>();
    private readonly reached = new Set<string>();

    sample(id: string, enough: boolean, now: number): boolean {
        if (!enough) {
            this.started.delete(id);
            return false;
        }
        if (this.reached.has(id)) return false;
        const start = this.started.get(id);
        if (start === undefined) {
            this.started.set(id, now);
            return false;
        }
        return now - start >= 1000 ? this.slide(id) : false;
    }

    slide(id: string): boolean {
        if (this.reached.has(id)) return false;
        this.started.delete(id);
        this.reached.add(id);
        return true;
    }

    delay(id: string, now: number): number | null {
        const start = this.started.get(id);
        return start === undefined ? null : Math.max(1, Math.ceil(start + 1000 - now));
    }

    reset(): void { this.started.clear(); }
}
