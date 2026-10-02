import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import type { DocumentReplacementState } from "./document-replacements";
import { canonicalAnnotationHistoryProposal, type DocumentAnnotationHistoryProposal } from "./document-annotation-history";
export type DocumentReplacementSaveHistory = {
    before: DocumentReplacementState;
    after: DocumentReplacementState;
};
/** assetId is the current expected image; destination comes only from the saved source. */
export type DocumentReplacementHistoryProposal = DocumentAnnotationHistoryProposal;
export type DocumentReplacementHistoryOperation = {
    operationId: string;
    stepId: string;
    sourceAssetId: string;
    assetId: string;
    sourceOperationId: string;
    action: "undo" | "redo";
    generation: number;
    revision: number;
    stateDigest: string;
    createdAt: string;
};
export type DocumentReplacementHistoryStatus = {
    operation: DocumentReplacementHistoryOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentReplacementHistoryOutcome = Omit<DocumentReplacementHistoryStatus, "operation"> & {
    operation: DocumentReplacementHistoryOperation;
    recovered: boolean;
};
export function canonicalReplacementHistoryProposal(value: DocumentReplacementHistoryProposal & {
    contentId: string;
}): string {
    return canonicalAnnotationHistoryProposal(value);
}
