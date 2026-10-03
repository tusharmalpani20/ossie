import type { DocumentDraft, DocumentSection } from './draft-types';
import type { DocumentHistoryContext } from './document-history';
import { draftId, draftString, invalidDraft } from './draft-validation';
import { validateDocumentSectionPlacement, type DocumentSectionPlacement } from './document-section-ordering';
export type DocumentSectionProposal = {
    generation: number;
    action: 'create' | 'delete' | 'remove' | 'restore';
    sectionId: string | null;
    title: string | null;
    placement: DocumentSectionPlacement;
    expectedRevision: number | null;
    sourceOperationId: string | null;
    expectedOperationId: string | null;
};
export type DocumentSectionOperation = {
    operationId: string;
    action: DocumentSectionProposal['action'];
    sectionId: string;
    placement: DocumentSectionPlacement;
    sectionDigest: string;
    sourceOperationId: string | null;
    generation: number;
    revision: number;
};
export type DocumentSectionStatus = {
    operation: DocumentSectionOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentSectionOutcome = Omit<DocumentSectionStatus, 'operation'> & {
    operation: DocumentSectionOperation;
    recovered: boolean;
};
function uuid(value: unknown) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
        return invalidDraft();
    return value.toLowerCase();
}
export function initialDocumentSection(id: string, title: string): DocumentSection {
    const name = draftString(title, 1, 255).trim();
    if (!name || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(name))
        return invalidDraft();
    return { id: draftId(id), title: name, blocks: [] };
}
export function canonicalInitialDocumentSection(id: string, title: string) { return JSON.stringify(initialDocumentSection(id, title)); }
export function canonicalDocumentSectionProposal(value: DocumentSectionProposal): string {
    const keys = ['generation', 'action', 'sectionId', 'title', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(k => !keys.includes(k)) || !Number.isSafeInteger(value.generation) || value.generation < 1 || value.generation > 1e9)
        return invalidDraft();
    const placement = validateDocumentSectionPlacement(value.placement);
    if (value.action === 'create' && value.sectionId === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null) {
        const title = initialDocumentSection('00000000000000000000000000', value.title!).title;
        return JSON.stringify({ generation: value.generation, action: value.action, sectionId: null, title, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    }
    if (value.action === 'delete' && value.title === null && Number.isSafeInteger(value.expectedRevision) && value.expectedRevision! >= 1 && value.sourceOperationId === null && value.expectedOperationId === null)
        return JSON.stringify({ generation: value.generation, action: value.action, sectionId: draftId(value.sectionId), title: null, placement, expectedRevision: value.expectedRevision, sourceOperationId: null, expectedOperationId: null });
    if ((value.action === 'remove' || value.action === 'restore') && value.title === null && value.expectedRevision === null)
        return JSON.stringify({ generation: value.generation, action: value.action, sectionId: draftId(value.sectionId), title: null, placement, expectedRevision: null, sourceOperationId: uuid(value.sourceOperationId), expectedOperationId: uuid(value.expectedOperationId) });
    return invalidDraft();
}
