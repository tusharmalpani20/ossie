import type { CaptureDestination, DocumentAnnotation } from '@ossie/shared';
import type { CaptureRedactionRecovery, CaptureRetakeRecovery } from './capture-types';

/** Safe controller responses; no credentials or authenticated URLs reach the UI. */
export type CaptureKind = "document" | "demo";
export type CaptureScope = {
  instanceId: string;
  origin: string;
  instanceLabel: string;
  actorId: string;
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  kind: CaptureKind;
  destination?: CaptureDestination;
};
export type CaptureSnapshot = {
  scope: CaptureScope;
  session: {
    id: string;
    state: "active" | "paused" | "finished" | "discarded" | "expired";
    revision: number;
    confirmedCount: number;
    contentId: string | null;
  } | null;
  status:
    | "starting"
    | "recording"
    | "paused"
    | "interrupted"
    | "reviewing"
    | "finalizing"
    | "saved";
  pending: boolean;
  finishUnknown: boolean;
  /** Informational and local to live capture, such as a skipped screenshot. */
  notice?: string;
  progress?: { elapsedMs: number; latest: { sequence: number; instruction: string }[] };
  redaction?: CaptureRedactionRecovery;
  retake?: CaptureRetakeRecovery;
  /** A retained retake is currently being submitted by this worker. */
  retakeUploading?: boolean;
  /** The worker still knows the original tab. Browser access is checked again on use. */
  canResume?: boolean;
  /** An explicit browser-authorized tab handoff can continue a clean workflow. */
  canContinueOnTab?: boolean;
  /** Whether the selected tab matches the binding and its known site. */
  activeOriginalTab?: boolean;
  /** Availability is ephemeral; no stored tab identity establishes authority. */
  canRetake?: boolean;
  error: string | null;
  shortcut: string | null;
  saved: {
    id: string;
    kind: CaptureKind;
    title: string;
    portalPath: string;
  } | null;
};
export type CaptureState = CaptureSnapshot | null;
export type CaptureAction = {
  /** Canonical UTC event instant from the confirmed server action. */
  capturedAt: string;
  id: string;
  sequence: number;
  instruction: string;
  pageTitle: string;
  sourceUrl: string | null;
  viewport: { width: number; height: number };
  click: { x: number; y: number };
  assetId: string;
};
export type CaptureActionPage = {
  items: CaptureAction[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type CaptureSelection = {
  actionId: string;
  instruction: string;
  altText: string;
  /** Document only; omission retains legacy inclusion. */
  includeSourceLink?: boolean;
  /** Document only; staged marks are frozen when Finish is submitted. */
  annotations?: DocumentAnnotation[];
  /** Both kinds; the server resolves this receipt against the original action. */
  redactionOperationId?: string;
};
export type CaptureFinishProposal = {
  title: string;
  summary: string;
  actions: CaptureSelection[];
} | {
  destination: Extract<CaptureDestination, { type: "existing" }>;
  actions: CaptureSelection[];
};
