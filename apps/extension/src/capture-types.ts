import type { CaptureDestination, CaptureRedactionOperation, CaptureRedactionProposal, DocumentAnnotation } from '@ossie/shared';
export type CaptureKind = "document" | "demo";
export type CaptureScope = {
  instanceId: string; origin: string; actorId: string; organizationId: string; projectId: string; kind: CaptureKind;
  instanceLabel: string; organizationName: string; projectName: string;
  /** Missing means legacy new Content; an existing descriptor stays frozen for this create operation. */
  destination?: CaptureDestination;
};
export type ServerCaptureReceipt = {
  id: string; instanceId: string; origin: string; organizationId: string; projectId: string; kind: CaptureKind;
  state: "active" | "paused" | "discarded" | "expired" | "finished";
  revision: number; confirmedCount: number; startedAt: string; updatedAt: string; recoveryDeadline: string;
  contentId: string | null; finishedAt: string | null;
  /** Existing capture requires a matching original descriptor; legacy new receipts may omit it. */
  destination?: CaptureDestination;
};
export type CaptureMetadata = {
  instruction: string; pageTitle: string; sourceUrl: string | null;
  viewport: { width: number; height: number }; click: { x: number; y: number };
  target: { tag: string; role: string | null }; capturedAt: string;
};
export type PendingCaptureAction = { operationId: string; metadata: CaptureMetadata; pngDataUrl: string };
export type CaptureFinishProposal = {
  operationId: string; revision: number; destination: { type: "new"; kind: CaptureKind };
  title: string; summary: string; actions: CaptureFinishAction[];
} | {
  operationId: string; revision: number; destination: Extract<CaptureDestination, { type: "existing" }>;
  actions: CaptureFinishAction[];
};
export type CaptureFinishAction = { actionId: string; instruction: string; altText: string; includeSourceLink?: boolean; annotations?: DocumentAnnotation[]; redactionOperationId?: string };
export type CaptureRedactionRecovery = {
  pending: { operationId: string; proposal: CaptureRedactionProposal } | null;
  results: CaptureRedactionOperation[];
};
export type CaptureRetakeRecovery = {
  review: { title: string; summary: string; actions: CaptureFinishAction[]; excluded: CaptureFinishAction[]; selectedActionId: string | null };
  pending: { sourceActionId: string; operationId: string } | null;
  results: Array<{ sourceActionId: string; candidateActionId: string; operationId: string; choice: null | 'original' | 'candidate' }>;
};
export type CaptureRecord = {
  version: 1; scope: CaptureScope; createOperationId: string; serverReceipt: ServerCaptureReceipt | null;
  localState: "paused" | "recording" | "interrupted" | "reviewing" | "finalizing" | "saved";
  pendingAction: PendingCaptureAction | null;
  finish: { operationId: string; proposal: CaptureFinishProposal } | null;
  saved: { id: string; kind: CaptureKind; title: string; portalPath: string } | null;
  error: string | null;
  /** Omission preserves legacy bytes; receipts never authorize a server operation. */
  redaction?: CaptureRedactionRecovery;
  /** Private review choices do not establish server action or live page authority. */
  retake?: CaptureRetakeRecovery;
};
// A persisted tab number never authorizes recording after worker/browser restart.
export type PageBinding = { tabId: number; windowId: number; documentId: string; nonce: string; documentUrl: string };
export type PageSnapshot = { href: string; title: string; viewport: { width: number; height: number }; scroll: { x: number; y: number } };
export type CapturePageEvent = { action: "captureEvent"; nonce: string; event: "click"; metadata: CaptureMetadata; snapshot: PageSnapshot; beforeNavigation?: true } |
  { action: "captureEvent"; nonce: string; event: "pause" | "navigation" | "review" | "controls" };
