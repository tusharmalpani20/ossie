import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext } from "./document-history";
import type { DocumentReplacementState } from "./document-replacements";
import { canonicalAnnotationHistoryProposal, type DocumentAnnotationHistoryProposal } from "./document-annotation-history";
export type DocumentRedactionSaveHistory = {
    before: DocumentReplacementState;
    after: DocumentReplacementState;
};
/** assetId is the current expected image; destination comes only from the saved source. */
export type DocumentRedactionHistoryProposal = DocumentAnnotationHistoryProposal;
export type DocumentRedactionHistoryOperation = {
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
export type DocumentRedactionHistoryStatus = {
    operation: DocumentRedactionHistoryOperation | null;
    content: DocumentHistoryContext;
    draft: DocumentDraft;
    stateBase64: string;
};
export type DocumentRedactionHistoryOutcome = Omit<DocumentRedactionHistoryStatus, "operation"> & {
    operation: DocumentRedactionHistoryOperation;
    recovered: boolean;
};
export function canonicalRedactionHistoryProposal(value: DocumentRedactionHistoryProposal & {
    contentId: string;
}): string {
    return canonicalAnnotationHistoryProposal(value);
}
