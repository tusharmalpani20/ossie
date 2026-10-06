import { copiedDemoScreen, validateDemoScreenPlacement, type DemoDraft, type DemoScreenPlacement } from '@ossie/shared';

/** Duplication retains the source, so it remains an ordinary neighbor in every gap. */
export function demoScreenDuplicationGap(draft: DemoDraft, chapterId: string, index: number): DemoScreenPlacement {
    const chapter = draft.chapters.find(chapter => chapter.id === chapterId);
    if (!chapter || !Number.isSafeInteger(index) || index < 0 || index > chapter.screens.length) throw Error('Choose an available Chapter position.');
    return { chapterId, previousScreenId: chapter.screens[index - 1]?.id ?? null, nextScreenId: chapter.screens[index]?.id ?? null };
}
/** Offer a current adjacent gap for explicit Review; never replace the frozen proposal. */
export function currentDemoScreenDuplicationGap(draft: DemoDraft, placement: DemoScreenPlacement): DemoScreenPlacement | null {
    const chapter = draft.chapters.find(chapter => chapter.id === placement.chapterId);
    if (!chapter) return null;
    const index = placement.previousScreenId === null ? 0 : chapter.screens.findIndex(screen => screen.id === placement.previousScreenId) + 1;
    if (placement.previousScreenId !== null && index === 0) return null;
    return demoScreenDuplicationGap(draft, chapter.id, index);
}
/** These caller-owned prospective IDs are for read-only navigation review, never submitted. */
export function demoScreenDuplicationPreview(draft: DemoDraft, sourceId: string, raw: DemoScreenPlacement, id: string, guideIds: string[]): DemoDraft {
    const placement = validateDemoScreenPlacement(raw), source = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === sourceId);
    const chapter = draft.chapters.find(chapter => chapter.id === placement.chapterId);
    if (!source || !chapter) throw Error('The source Screen or destination Chapter is unavailable.');
    const index = placement.nextScreenId === null ? chapter.screens.length : chapter.screens.findIndex(screen => screen.id === placement.nextScreenId);
    if (index < 0 || JSON.stringify(demoScreenDuplicationGap(draft, chapter.id, index)) !== JSON.stringify(placement)) throw Error('The reviewed position changed.');
    const result = structuredClone(draft), copy = copiedDemoScreen(source, id, guideIds);
    result.chapters.find(chapter => chapter.id === placement.chapterId)!.screens.splice(index, 0, copy);
    return result;
}
/** Only copied payload and displayed order/names/navigation participate in stale review. */
export function demoScreenDuplicationReviewKey(draft: DemoDraft, sourceId: string): string {
    return JSON.stringify(draft.chapters.map(chapter => ({
        id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => screen.id === sourceId ? screen : {
            id: screen.id, title: screen.title, overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })),
        }),
    })));
}

/** Ordinals distinguish intentionally identical source/copy titles without rewriting payload. */
export function demoScreenDuplicationScreenName(draft: DemoDraft, id: string | null): string {
    if (id === null) return 'No Screen';
    const screens = draft.chapters.flatMap(chapter => chapter.screens), index = screens.findIndex(screen => screen.id === id);
    return index < 0 ? 'Unavailable Screen' : `Screen ${index + 1} · “${screens[index]!.title}”`;
}
