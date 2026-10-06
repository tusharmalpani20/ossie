import type { DemoDraft, DemoCtaInput } from './draft-types';
import { draftId, invalidDraft } from './draft-validation';
import { validateDemoCtaInput } from './demo-cta-lifecycle';
export type DemoCtaPlacement = {
    screenId: string;
    previousOverlayId: string | null;
    nextOverlayId: string | null;
};
export type DemoCtaProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    ctaId: string | null;
    cta: DemoCtaInput | null;
    placement: DemoCtaPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DemoCtaOperation = {
    operationId: string;
    action: DemoCtaProposal['action'];
    ctaId: string;
    placement: DemoCtaPlacement;
    ctaDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DemoCtaStatus = {
    operation: DemoCtaOperation | null;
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
export type DemoCtaOutcome = Omit<DemoCtaStatus, 'operation'> & {
    operation: DemoCtaOperation;
    recovered: boolean;
};
export function validateDemoCtaPlacement(value: unknown): DemoCtaPlacement {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalidDraft();
    const p = value as Record<string, unknown>, keys = ['screenId', 'previousOverlayId', 'nextOverlayId'];
    if (Reflect.ownKeys(p).length !== 3 || Reflect.ownKeys(p).some(k => typeof k !== 'string' || !keys.includes(k)))
        return invalidDraft();
    const previousOverlayId = p.previousOverlayId === null ? null : draftId(p.previousOverlayId), nextOverlayId = p.nextOverlayId === null ? null : draftId(p.nextOverlayId);
    if (previousOverlayId !== null && previousOverlayId === nextOverlayId)
        return invalidDraft();
    return { screenId: draftId(p.screenId), previousOverlayId, nextOverlayId };
}
function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function canonicalDemoCtaProposal(value: DemoCtaProposal & {
    contentId: string;
}): string {
    const keys = ['contentId', 'generation', 'action', 'ctaId', 'cta', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== 9 || Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 999999999)
        return invalidDraft();
    const contentId = draftId(value.contentId), placement = validateDemoCtaPlacement(value.placement);
    if (value.action === 'create' && value.ctaId === null && value.cta !== null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ctaId: null, cta: validateDemoCtaInput(value.cta), placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if (value.action === 'delete' && value.cta === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ctaId: draftId(value.ctaId), cta: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.cta === null && value.expectedRevision === null)
        return JSON.stringify({ contentId, generation: value.generation, action: value.action, ctaId: draftId(value.ctaId), cta: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
