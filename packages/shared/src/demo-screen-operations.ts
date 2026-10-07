import type { DemoDraft, DemoScreenInput } from './draft-types';
import { draftId, invalidDraft, validateDemoScreenInput } from './draft-validation';
import {validateDemoCardInput,type DemoCardInput,type DemoCardKind} from './demo-card-model';
export type DemoScreenCreationInput = DemoScreenInput | DemoCardInput;
export type DemoScreenPlacement = {
    chapterId: string;
    previousScreenId: string | null;
    nextScreenId: string | null;
};
export type DemoScreenProposal = {
    generation: number;
    action: 'create' | 'duplicate' | 'delete' | 'remove' | 'restore';
    screenId: string | null;
    screen: DemoScreenCreationInput | null;
    placement: DemoScreenPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoScreenDuplicateSource = { screenId: string; screenDigest: string; guideIds: string[] };
export type DemoScreenOperation = {
    operationId: string;
    action: DemoScreenProposal['action'];
    duplicateSource?: DemoScreenDuplicateSource;
    /** Original card creation retains the durable CTA ID for recovery validation. */
    cardSource?: {cardKind:DemoCardKind;actionId:string};
    screenId: string;
    placement: DemoScreenPlacement;
    screenDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoScreenStatus = {
    operation: DemoScreenOperation | null;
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
export type DemoScreenOutcome = Omit<DemoScreenStatus, 'operation'> & {
    operation: DemoScreenOperation;
    recovered: boolean;
};
export function validateDemoScreenPlacement(value: unknown): DemoScreenPlacement {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const p = value as Record<string, unknown>, keys = ['chapterId', 'previousScreenId', 'nextScreenId'];
    if (Object.keys(p).length !== 3 || Object.keys(p).some(k => !keys.includes(k)))
        return invalidDraft();
    const previousScreenId = p.previousScreenId === null ? null : draftId(p.previousScreenId), nextScreenId = p.nextScreenId === null ? null : draftId(p.nextScreenId);
    if (previousScreenId !== null && previousScreenId === nextScreenId)
        return invalidDraft();
    return { chapterId: draftId(p.chapterId), previousScreenId, nextScreenId };
}
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDemoScreenProposal(value: DemoScreenProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'screenId', 'screen', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 9 || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDemoScreenPlacement(value.placement);
    if (value.action === 'create' && value.screenId === null && value.screen !== null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId: null, screen: value.screen && typeof value.screen === 'object' && 'cardKind' in value.screen ? validateDemoCardInput(value.screen) : validateDemoScreenInput(value.screen), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'delete' || value.action === 'duplicate') && value.screen === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId: draftId(value.screenId), screen: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.screen === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, screenId: draftId(value.screenId), screen: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
