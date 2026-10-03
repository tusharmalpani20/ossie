import type { DemoDraft, DemoGuideInput } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoGuideInput } from './demo-guide-lifecycle';
export type DemoGuidePlacement = {
    screenId: string;
    previousGuideId: string | null;
    nextGuideId: string | null;
};
export type DemoGuideProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    guideId: string | null;
    guide: DemoGuideInput | null;
    placement: DemoGuidePlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoGuideOperation = {
    operationId: string;
    action: DemoGuideProposal['action'];
    guideId: string;
    placement: DemoGuidePlacement;
    guideDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoGuideStatus = {
    operation: DemoGuideOperation | null;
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
export type DemoGuideOutcome = Omit<DemoGuideStatus, 'operation'> & {
    operation: DemoGuideOperation;
    recovered: boolean;
};
export function validateDemoGuidePlacement(value: unknown): DemoGuidePlacement {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const p = value as Record<string, unknown>, keys = ['screenId', 'previousGuideId', 'nextGuideId'];
    if (Object.keys(p).length !== 3 || Object.keys(p).some(k => !keys.includes(k)))
        return invalidDraft();
    const previousGuideId = p.previousGuideId === null ? null : draftId(p.previousGuideId), nextGuideId = p.nextGuideId === null ? null : draftId(p.nextGuideId);
    if (previousGuideId !== null && previousGuideId === nextGuideId)
        return invalidDraft();
    return { screenId: draftId(p.screenId), previousGuideId, nextGuideId };
}
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDemoGuideProposal(value: DemoGuideProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'guideId', 'guide', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 9 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDemoGuidePlacement(value.placement);
    if (value.action === 'create' && value.guideId === null && value.guide !== null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, guideId: null, guide: validateDemoGuideInput(value.guide), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if (value.action === 'delete' && value.guide === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, guideId: draftId(value.guideId), guide: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.guide === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, guideId: draftId(value.guideId), guide: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
