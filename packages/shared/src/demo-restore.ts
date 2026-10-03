import type { DemoDraft } from "./draft-types";
import type { DemoHistoryContext, DemoHistoryEvent } from "./demo-history";
export type DemoRestoreMedia = {
  required: number;
  available: number;
  missing: {
    assetId: string;
    screenTitles: string[];
  }[];
};
export type DemoRestoreReview = {
  content: DemoHistoryContext;
  current: DemoDraft;
  event: DemoHistoryEvent;
  requested: DemoDraft;
  media: DemoRestoreMedia;
};
export type DemoRestoreProposal = {
  historyId: string;
  expectedGeneration: number;
  expectedRevision: number;
  confirmation: true;
};
export type DemoRestoreOperation = {
  operationId: string;
  sourceHistoryId: string;
  historyId: string;
  previousGeneration: number;
  previousRevision: number;
  generation: number;
  revision: number;
  createdAt: string;
};
export type DemoRestoreStatus = {
  operation: DemoRestoreOperation | null;
  content: DemoHistoryContext;
  draft: DemoDraft;
};
export type DemoRestoreOutcome = {
  operation: DemoRestoreOperation;
  content: DemoHistoryContext;
  draft: DemoDraft;
  recovered: boolean;
};
