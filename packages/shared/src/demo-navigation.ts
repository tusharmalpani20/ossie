import type { DemoDraft } from './draft-types';
import { previewDemoScreenMove } from './demo-screen-moves';
import type { DemoScreenMove } from './demo-screen-move-operations';
export type DemoNavigationIssue = {
    type: 'missing-start' | 'terminal-next';
    chapterId: string;
    screenId: string | null;
    overlayId: string | null;
};
export type DemoNavigation = {
    startScreenId: string | null;
    next: {
        chapterId: string;
        screenId: string;
        overlayId: string;
        targetScreenId: string | null;
    }[];
    issues: DemoNavigationIssue[];
};
export function demoNavigation(draft: DemoDraft): DemoNavigation {
    const startScreenId = draft.chapters[0]?.screens[0]?.id ?? null;
    const issues: DemoNavigationIssue[] = startScreenId === null ? [{ type: 'missing-start', chapterId: draft.chapters[0]!.id, screenId: null, overlayId: null }] : [];
    const sequence = draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ chapter, screen })));
    const next = sequence.flatMap(({ chapter, screen }, index) => screen.overlays.filter(o => o.destination.type === 'next').map(overlay => {
        const targetScreenId = sequence[index + 1]?.screen.id ?? null;
        if (targetScreenId === null)
            issues.push({ type: 'terminal-next', chapterId: chapter.id, screenId: screen.id, overlayId: overlay.id });
        return { chapterId: chapter.id, screenId: screen.id, overlayId: overlay.id, targetScreenId };
    }));
    return { startScreenId, next, issues };
}
export function demoScreenMoveConsequences(draft: DemoDraft, move: DemoScreenMove) {
    const before = demoNavigation(draft), after = demoNavigation(previewDemoScreenMove(draft, move)), newNext = new Map(after.next.map(n => [n.overlayId, n]));
    const nextChanges = before.next.flatMap(previous => {
        const current = newNext.get(previous.overlayId)!;
        return previous.targetScreenId === current.targetScreenId ? [] : [{ chapterId: previous.chapterId, screenId: previous.screenId, overlayId: previous.overlayId, beforeScreenId: previous.targetScreenId, afterScreenId: current.targetScreenId }];
    });
    return { before, after, nextChanges, start: { beforeScreenId: before.startScreenId, afterScreenId: after.startScreenId } };
}
import { previewDemoChapterMove } from './demo-chapter-moves';
import type { DemoChapterMove } from './demo-chapter-move-operations';
export function demoChapterMoveConsequences(draft: DemoDraft, move: DemoChapterMove) {
    const before = demoNavigation(draft), after = demoNavigation(previewDemoChapterMove(draft, move)), newNext = new Map(after.next.map(n => [n.overlayId, n]));
    const nextChanges = before.next.flatMap(previous => {
        const current = newNext.get(previous.overlayId)!;
        return previous.targetScreenId === current.targetScreenId ? [] : [{ chapterId: previous.chapterId, screenId: previous.screenId, overlayId: previous.overlayId, beforeScreenId: previous.targetScreenId, afterScreenId: current.targetScreenId }];
    });
    return { before, after, nextChanges, start: { beforeScreenId: before.startScreenId, afterScreenId: after.startScreenId } };
}
