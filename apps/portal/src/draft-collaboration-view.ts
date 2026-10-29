import type { MoveView } from "./draft-move-controller";
import type { Draft } from "@ossie/shared";

export type DraftPresence = { id: string; name: string; field: string | null };
export type DraftCollaborationView = {
  draft: Draft | null;
  connected: boolean;
  synced: boolean;
  sourceReady: boolean;
  checkingAccess: boolean;
  pending: number;
  error: string;
  undo: number;
  redo: number;
  presence: DraftPresence[];
  stale: boolean;
  invalidLabels: boolean;
  historyBusy: boolean;
  historyUnavailable: string;
  captureBatch: MoveView;
  captureBatchSource: MoveView;
  move: MoveView;
  text: MoveView;
  step: MoveView;
  demoScreen: MoveView;
  demoScreenReplacement: MoveView;
  demoScreenCrop: MoveView;
  demoChapter: MoveView;
  demoScreenMove: MoveView;
  demoChapterMove: MoveView;
  demoGuideDestination: MoveView;
  demoGuide: MoveView;
  demoCta: MoveView;
  demoCtaSave: MoveView;
  demoHighlight: MoveView;
  demoTextNote: MoveView;
  demoTextNoteSave: MoveView;
  demoHighlightSave: MoveView;
  divider: MoveView;
  gif: MoveView;
  header: MoveView;
  callout: MoveView;
  redaction: MoveView;
  attachment: MoveView;
  removal: MoveView;
  replacement: MoveView;
  annotation: MoveView;
  sectionMove: MoveView;
  sectionCreation: MoveView;
  sectionCreationProposal: string;
  sectionProposal: string;
};
export const initialDraftCollaborationView: DraftCollaborationView = {
  draft: null,
  connected: false,
  synced: false,
  sourceReady: false,
  checkingAccess: false,
  pending: 0,
  error: "",
  undo: 0,
  redo: 0,
  presence: [],
  stale: false,
  invalidLabels: false,
  historyBusy: false,
  historyUnavailable: "",
  captureBatch: { pending: false, unknown: false, conflict: false, error: "" },
  captureBatchSource: { pending: false, unknown: false, conflict: false, error: "" },
  move: { pending: false, unknown: false, conflict: false, error: "" },
  text: { pending: false, unknown: false, conflict: false, error: "" },
  gif: { pending: false, unknown: false, conflict: false, error: "" },
  divider: { pending: false, unknown: false, conflict: false, error: "" },
  header: { pending: false, unknown: false, conflict: false, error: "" },
  callout: { pending: false, unknown: false, conflict: false, error: "" },
  demoScreenReplacement: { pending: false, unknown: false, conflict: false, error: "" },
  demoScreenCrop: { pending: false, unknown: false, conflict: false, error: "" },
  demoScreen: { pending: false, unknown: false, conflict: false, error: "" },
  demoChapter: { pending: false, unknown: false, conflict: false, error: "" },
  demoScreenMove: { pending: false, unknown: false, conflict: false, error: "" },
  demoChapterMove: { pending: false, unknown: false, conflict: false, error: "" },
  demoGuideDestination: { pending: false, unknown: false, conflict: false, error: "" },
  demoGuide: { pending: false, unknown: false, conflict: false, error: "" },
  demoCta: { pending: false, unknown: false, conflict: false, error: "" },
  demoCtaSave: { pending: false, unknown: false, conflict: false, error: "" },
  demoHighlight: { pending: false, unknown: false, conflict: false, error: "" },
  demoTextNote: { pending: false, unknown: false, conflict: false, error: "" },
  demoTextNoteSave: { pending: false, unknown: false, conflict: false, error: "" },
  demoHighlightSave: { pending: false, unknown: false, conflict: false, error: "" },
  step: { pending: false, unknown: false, conflict: false, error: "" },
  redaction: { pending: false, unknown: false, conflict: false, error: "" },
  attachment: { pending: false, unknown: false, conflict: false, error: "" },
  removal: { pending: false, unknown: false, conflict: false, error: "" },
  replacement: { pending: false, unknown: false, conflict: false, error: "" },
  annotation: { pending: false, unknown: false, conflict: false, error: "" },
  sectionMove: { pending: false, unknown: false, conflict: false, error: "" },
  sectionCreation: {
    pending: false,
    unknown: false,
    conflict: false,
    error: "",
  },
  sectionCreationProposal: "",
  sectionProposal: "",
};
