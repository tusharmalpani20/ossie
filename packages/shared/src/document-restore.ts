import type { DocumentDraft } from "./draft-types";
import type { DocumentHistoryContext, DocumentHistoryEvent } from "./document-history";
export type DocumentRestoreMedia = {
  required: number;
  available: number;
  missing: {
    assetId: string;
    stepTitles: string[];
  }[];
};
export type DocumentRestoreReview = {
  content: DocumentHistoryContext;
  current: DocumentDraft;
  event: DocumentHistoryEvent;
  requested: DocumentDraft;
  media: DocumentRestoreMedia;
};
export type DocumentRestoreProposal = {
  historyId: string;
  expectedGeneration: number;
  expectedRevision: number;
  confirmation: true;
};
export type DocumentRestoreOperation = {
  operationId: string;
  sourceHistoryId: string;
  historyId: string;
  previousGeneration: number;
  previousRevision: number;
  generation: number;
  revision: number;
  createdAt: string;
};
export type DocumentRestoreStatus = {
  operation: DocumentRestoreOperation | null;
  content: DocumentHistoryContext;
  draft: DocumentDraft;
};
export type DocumentRestoreOutcome = {
  operation: DocumentRestoreOperation;
  content: DocumentHistoryContext;
  draft: DocumentDraft;
  recovered: boolean;
};
