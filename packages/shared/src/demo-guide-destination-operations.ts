import type { DemoDraft, DemoGuideDestination } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoGuideDestination } from './demo-guide-destination';
export type DemoGuideDestinationProposal = {
    generation: number;
    action: 'change' | 'undo' | 'redo';
    guideId: string;
    before: DemoGuideDestination;
    after: DemoGuideDestination;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoGuideDestinationOperation = {
    operationId: string;
    action: DemoGuideDestinationProposal['action'];
    guideId: string;
    before: DemoGuideDestination;
    after: DemoGuideDestination;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoGuideDestinationStatus = {
    operation: DemoGuideDestinationOperation | null;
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
export type DemoGuideDestinationOutcome = Omit<DemoGuideDestinationStatus, 'operation'> & {
    operation: DemoGuideDestinationOperation;
    recovered: boolean;
};
function uuid(value: unknown) { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    return invalidDraft(); return value.toLowerCase(); }
export function canonicalDemoGuideDestinationProposal(value: DemoGuideDestinationProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'guideId', 'before', 'after', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 9 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), guideId = draftId(value.guideId), before = validateDemoGuideDestination(value.before), after = validateDemoGuideDestination(value.after);
    if (JSON.stringify(before) === JSON.stringify(after))
        return invalidDraft();
    const common = { contentId, generation: value.generation, action: value.action, guideId, before, after };
    if (value.action === 'change' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ ...common, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'undo' || value.action === 'redo') && value.expectedRevision === null)
        return JSON.stringify({ ...common, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
