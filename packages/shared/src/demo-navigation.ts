import type { DemoDraft } from './draft-types';
import { previewDemoScreenMove } from './demo-screen-moves';
import { intersectDemoCropRectangle } from './demo-crop-presentation';
import type { DemoScreenMove } from './demo-screen-move-operations';
export type DemoNavigationIssue = {
    type: 'missing-start' | 'terminal-next' | 'missing-screen' | 'missing-chapter' | 'empty-chapter' | 'no-reachable-finish';
    chapterId: string;
    screenId: string | null;
    overlayId: string | null;
};
export type DemoGuideResolution = {
    chapterId: string;
    screenId: string;
    overlayId: string;
    destination: import('./draft-types').DemoGuideDestination;
    targetScreenId: string | null;
    targetChapterId: string | null;
    url: string | null;
    status: 'stay' | 'resolved' | 'finish' | 'external' | 'broken';
    issue: DemoNavigationIssue['type'] | null;
};
export type DemoNavigation = {
    startScreenId: string | null;
    next: {
        chapterId: string;
        screenId: string;
        overlayId: string;
        targetScreenId: string | null;
    }[];
    destinations: DemoGuideResolution[];
    reachableFinish: boolean;
    issues: DemoNavigationIssue[];
};
/** One resolver for authoring and future Preview; never rewrites a retained broken route. */
export function resolveDemoGuideDestination(draft: DemoDraft, guideId: string): DemoGuideResolution {
    const sequence = draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ chapter, screen })));
    const index = sequence.findIndex(({ screen }) => screen.overlays.some(g => g.id === guideId));
    if (index < 0)
        throw new Error('This Overlay is unavailable.');
    const { chapter, screen } = sequence[index]!, guide = screen.overlays.find(g => g.id === guideId)!;
    if (guide.type !== 'guide' && guide.type !== 'cta') throw new Error('This Overlay has no destination.');
    const destination = guide.destination;
    const base = { chapterId: chapter.id, screenId: screen.id, overlayId: guide.id, destination, targetScreenId: null, targetChapterId: null, url: null };
    if (destination.type === 'none')
        return { ...base, status: 'stay', issue: null };
    if (destination.type === 'finish')
        return { ...base, status: 'finish', issue: null };
    if (destination.type === 'url')
        return { ...base, url: destination.url, status: 'external', issue: null };
    let targetScreenId: string | null = null, targetChapterId: string | null = null, issue: DemoNavigationIssue['type'] | null = null;
    if (destination.type === 'next') {
        targetScreenId = sequence[index + 1]?.screen.id ?? null;
        issue = targetScreenId ? null : 'terminal-next';
    }
    if (destination.type === 'screen') {
        const target = sequence.find(s => s.screen.id === destination.screenId);
        targetScreenId = target?.screen.id ?? null;
        targetChapterId = target?.chapter.id ?? null;
        issue = target ? null : 'missing-screen';
    }
    if (destination.type === 'chapter') {
        const target = draft.chapters.find(c => c.id === destination.chapterId);
        targetChapterId = target?.id ?? null;
        targetScreenId = target?.screens[0]?.id ?? null;
        issue = !target ? 'missing-chapter' : !targetScreenId ? 'empty-chapter' : null;
    }
    if (targetScreenId && !targetChapterId)
        targetChapterId = sequence.find(s => s.screen.id === targetScreenId)!.chapter.id;
    return { ...base, targetScreenId, targetChapterId, status: issue ? 'broken' : 'resolved', issue };
}
export function demoNavigation(draft: DemoDraft): DemoNavigation {
    const startScreenId = draft.chapters[0]?.screens[0]?.id ?? null;
    const destinations = draft.chapters.flatMap(c => c.screens.flatMap(s => s.overlays.filter(g => g.type === 'guide' || g.type === 'cta').map(g => resolveDemoGuideDestination(draft, g.id))));
    // Retained destinations still need validation. Only playable actions can
    // contribute to a route from the start to Finish.
    const excludedCtas = new Set(draft.chapters.flatMap(c => c.screens.flatMap(s =>
        'cardKind' in s || !s.crop ? [] : s.overlays.filter(g => g.type === 'cta' && !intersectDemoCropRectangle(g.rect, s.crop)).map(g => g.id))));
    const next = destinations.filter(d => d.destination.type === 'next').map(({ chapterId, screenId, overlayId, targetScreenId }) => ({ chapterId, screenId, overlayId, targetScreenId }));
    const issues: DemoNavigationIssue[] = destinations.filter(d => d.issue).map(d => ({ type: d.issue!, chapterId: d.chapterId, screenId: d.screenId, overlayId: d.overlayId }));
    if (!startScreenId)
        issues.unshift({ type: 'missing-start', chapterId: draft.chapters[0]!.id, screenId: null, overlayId: null });
    const visited = new Set<string>(), pending = startScreenId ? [startScreenId] : [];
    let reachableFinish = false;
    while (pending.length) {
        const id = pending.pop()!;
        if (visited.has(id))
            continue;
        visited.add(id);
        for (const route of destinations.filter(d => d.screenId === id && !excludedCtas.has(d.overlayId))) {
            if (route.status === 'finish')
                reachableFinish = true;
            if (route.targetScreenId)
                pending.push(route.targetScreenId);
        }
    }
    if (!reachableFinish)
        issues.push({ type: 'no-reachable-finish', chapterId: draft.chapters[0]!.id, screenId: startScreenId, overlayId: null });
    return { startScreenId, next, destinations, reachableFinish, issues };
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
import { demoScreenPlacement } from './demo-screen-lifecycle';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';
import { DocumentMoveConflict } from './document-ordering';
/** Fresh immutable review; deletion leaves the retained parent Chapter in place. */
export function previewDemoScreenDeletion(draft: DemoDraft, screenId: string, raw: DemoScreenPlacement): DemoDraft {
    const placement = validateDemoScreenPlacement(raw);
    if (JSON.stringify(demoScreenPlacement(draft, screenId)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const result = structuredClone(draft), chapter = result.chapters.find(c => c.id === placement.chapterId)!;
    chapter.screens.splice(chapter.screens.findIndex(s => s.id === screenId), 1);
    return result;
}
export function demoScreenDeletionConsequences(draft: DemoDraft, screenId: string, placement: DemoScreenPlacement) {
    const before = demoNavigation(draft), after = demoNavigation(previewDemoScreenDeletion(draft, screenId, placement)), newNext = new Map(after.next.map(n => [n.overlayId, n]));
    const nextChanges = before.next.flatMap(previous => { const current = newNext.get(previous.overlayId); return !current || previous.targetScreenId === current.targetScreenId ? [] : [{ chapterId: previous.chapterId, screenId: previous.screenId, overlayId: previous.overlayId, beforeScreenId: previous.targetScreenId, afterScreenId: current.targetScreenId }]; });
    return { before, after, nextChanges, start: { beforeScreenId: before.startScreenId, afterScreenId: after.startScreenId } };
}
import { demoChapterPlacement } from './demo-chapter-lifecycle';
import { validateDemoChapterPlacement, type DemoChapterPlacement } from './demo-chapter-operations';
export function previewDemoChapterDeletion(draft: DemoDraft, chapterId: string, raw: DemoChapterPlacement): DemoDraft {
    const placement = validateDemoChapterPlacement(raw);
    if (draft.chapters.length <= 1 || JSON.stringify(demoChapterPlacement(draft, chapterId)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const result = structuredClone(draft);
    result.chapters.splice(result.chapters.findIndex(c => c.id === chapterId), 1);
    return result;
}
export function demoChapterDeletionConsequences(draft: DemoDraft, chapterId: string, placement: DemoChapterPlacement) {
    const before = demoNavigation(draft), after = demoNavigation(previewDemoChapterDeletion(draft, chapterId, placement)), newNext = new Map(after.next.map(n => [n.overlayId, n]));
    const nextChanges = before.next.flatMap(previous => { const current = newNext.get(previous.overlayId); return !current || previous.targetScreenId === current.targetScreenId ? [] : [{ chapterId: previous.chapterId, screenId: previous.screenId, overlayId: previous.overlayId, beforeScreenId: previous.targetScreenId, afterScreenId: current.targetScreenId }]; });
    return { before, after, nextChanges, start: { beforeScreenId: before.startScreenId, afterScreenId: after.startScreenId } };
}
