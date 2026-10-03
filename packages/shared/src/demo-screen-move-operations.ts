import type { DemoDraft } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';
export type DemoScreenMove = {
    screenId: string;
    from: DemoScreenPlacement;
    to: DemoScreenPlacement;
};
export type DemoScreenMoveProposal = DemoScreenMove & {
    generation: number;
    action: 'move' | 'undo' | 'redo';
    screenDigest: string;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoScreenMoveOperation = DemoScreenMove & {
    operationId: string;
    action: DemoScreenMoveProposal['action'];
    screenDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoScreenMoveStatus = {
    operation: DemoScreenMoveOperation | null;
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
export type DemoScreenMoveOutcome = Omit<DemoScreenMoveStatus, 'operation'> & {
    operation: DemoScreenMoveOperation;
    recovered: boolean;
};
export function validateDemoScreenMove(value: DemoScreenMove): DemoScreenMove {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 || Object.keys(value).some(k => !['screenId', 'from', 'to'].includes(k)))
        return invalidDraft();
    const screenId = draftId(value.screenId), from = validateDemoScreenPlacement(value.from), to = validateDemoScreenPlacement(value.to);
    if ([from.previousScreenId, from.nextScreenId, to.previousScreenId, to.nextScreenId].includes(screenId) || JSON.stringify(from) === JSON.stringify(to))
        return invalidDraft();
    return { screenId, from, to };
}
function uuid(value: unknown) { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    return invalidDraft(); return value.toLowerCase(); }
export function canonicalDemoScreenMoveProposal(value: DemoScreenMoveProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'screenId', 'from', 'to', 'screenDigest', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 10 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9 || typeof value.screenDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.screenDigest))
        return invalidDraft();
    const contentId = draftId(value.contentId), move = validateDemoScreenMove({ screenId: value.screenId, from: value.from, to: value.to });
    if (value.action === 'move' && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ...move, screenDigest: value.screenDigest, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'undo' || value.action === 'redo') && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ...move, screenDigest: value.screenDigest, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
