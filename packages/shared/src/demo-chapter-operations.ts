import type { DemoDraft, DemoChapterInput } from './draft-types';
import { draftId, invalidDraft, validateDemoChapterInput } from './draft-validation';
export type DemoChapterPlacement = {
    previousChapterId: string | null;
    nextChapterId: string | null;
};
export type DemoChapterProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    chapterId: string | null;
    chapter: DemoChapterInput | null;
    placement: DemoChapterPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoChapterOperation = {
    operationId: string;
    action: DemoChapterProposal['action'];
    chapterId: string;
    placement: DemoChapterPlacement;
    chapterDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoChapterStatus = {
    operation: DemoChapterOperation | null;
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
export type DemoChapterOutcome = Omit<DemoChapterStatus, 'operation'> & {
    operation: DemoChapterOperation;
    recovered: boolean;
};
export function validateDemoChapterPlacement(value: unknown): DemoChapterPlacement {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const p = value as Record<string, unknown>, keys = ['previousChapterId', 'nextChapterId'];
    if (Object.keys(p).length !== 2 || Object.keys(p).some(k => !keys.includes(k)))
        return invalidDraft();
    const previousChapterId = p.previousChapterId === null ? null : draftId(p.previousChapterId), nextChapterId = p.nextChapterId === null ? null : draftId(p.nextChapterId);
    if (previousChapterId !== null && previousChapterId === nextChapterId)
        return invalidDraft();
    return { previousChapterId, nextChapterId };
}
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDemoChapterProposal(value: DemoChapterProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'chapterId', 'chapter', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 9 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDemoChapterPlacement(value.placement);
    if (value.action === 'create' && value.chapterId === null && value.chapter !== null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, chapterId: null, chapter: validateDemoChapterInput(value.chapter), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if (value.action === 'delete' && value.chapter === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, chapterId: draftId(value.chapterId), chapter: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.chapter === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, chapterId: draftId(value.chapterId), chapter: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
