import type { DemoDraft, DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
import { demoScreenDuplicationReviewKey } from './demo-screen-duplication-review';
/** Freeze all displayed source payload, labels, order and navigation before replacement. */
export const demoScreenReplacementReviewKey = demoScreenDuplicationReviewKey;
export function demoScreenReplacementPreview(source: DemoScreenshotScreen, image: { assetId: string; altText: string; width: number; height: number }, keepGuides: boolean): DemoScreenshotScreen {
    if ("cardKind" in source) throw Error("Cards do not have screenshots to replace.");
    return { ...structuredClone(source), ...image, fit: 'contain', overlays: keepGuides ? structuredClone(source.overlays) : [] };
}
export function demoScreenReplacementAltError(value: string): string {
    return !value.trim() || value.length > 1000 || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)
        ? 'Describe the replacement screenshot using 1–1,000 valid characters.' : '';
}
/** Explicit inbound Screen links survive replacement, even if its visible actions are removed. */
export function demoScreenReplacementInbound(draft: DemoDraft, source: DemoScreen) {
    return draft.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.id === source.id ? [] : screen.overlays.flatMap(guide =>
        (guide.type === 'guide' || guide.type === 'cta') && guide.destination.type === 'screen' && guide.destination.screenId === source.id
            ? [{ screenId: screen.id, guideId: guide.id, title: guide.title, targetId: source.id }] : []));
}
