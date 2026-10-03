import type { DemoDraft } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoChapterPlacement, type DemoChapterPlacement } from './demo-chapter-operations';
export type DemoChapterMove = {
    chapterId: string;
    from: DemoChapterPlacement;
    to: DemoChapterPlacement;
};
export type DemoChapterMoveProposal = DemoChapterMove & {
    generation: number;
    action: 'move' | 'undo' | 'redo';
    chapterDigest: string;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoChapterMoveOperation = DemoChapterMove & {
    operationId: string;
    action: DemoChapterMoveProposal['action'];
    chapterDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoChapterMoveStatus = {
    operation: DemoChapterMoveOperation | null;
    content: {
        id: string;
        projectId: string;
        kind: 'demo';
        title: string;
        revision: number;
        generation: number;
    };
    draft: DemoDraft;
    stateBase64: string;
};
export type DemoChapterMoveOutcome = Omit<DemoChapterMoveStatus, 'operation'> & {
    operation: DemoChapterMoveOperation;
    recovered: boolean;
};
export function validateDemoChapterMove(value: DemoChapterMove): DemoChapterMove {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 || Object.keys(value).some(k => !['chapterId', 'from', 'to'].includes(k)))
        return invalidDraft();
    const chapterId = draftId(value.chapterId), from = validateDemoChapterPlacement(value.from), to = validateDemoChapterPlacement(value.to);
    if ([from.previousChapterId, from.nextChapterId, to.previousChapterId, to.nextChapterId].includes(chapterId) || JSON.stringify(from) === JSON.stringify(to))
        return invalidDraft();
    return { chapterId, from, to };
}
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDemoChapterMoveProposal(value: DemoChapterMoveProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'chapterId', 'from', 'to', 'chapterDigest', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 10 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9 || typeof value.chapterDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.chapterDigest))
        return invalidDraft();
    const contentId = draftId(value.contentId), move = validateDemoChapterMove({ chapterId: value.chapterId, from: value.from, to: value.to });
    if (value.action === 'move' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ...move, chapterDigest: value.chapterDigest, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'undo' || value.action === 'redo') && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ...move, chapterDigest: value.chapterDigest, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
