import type {
  DocumentBlockPlacement, DocumentSectionPlacement, DocumentCalloutOperation,
  DocumentGifOperation, DocumentDividerOperation, DocumentHeaderOperation,
  DocumentStepOperation, DocumentRedactionOperation, DocumentAttachmentOperation,
  DocumentRemovalOperation, DocumentReplacementOperation, DocumentAnnotationOperation,
} from "@ossie/shared";
import type { DemoScreenReplacementHistory } from "./draft-demo-screen-replacement-controller";

export type MoveHistory = {
  operationId: string;
  blockId: string;
  before: DocumentBlockPlacement;
  after: DocumentBlockPlacement;
  revision: number;
  generation: number;
};
export type SectionMoveHistory = {
  operationId: string;
  sectionId: string;
  before: DocumentSectionPlacement;
  after: DocumentSectionPlacement;
  generation: number;
  revision: number;
};
export type LegacySectionLifecycleHistory = {
  operationId: string;
  action: "create" | "remove" | "restore";
  sectionId: string;
  placement: DocumentSectionPlacement;
  titleDigest: string;
  generation: number;
  revision: number;
};
export type ModernSectionHistory = Omit<import("@ossie/shared").DocumentSectionOperation, "sourceOperationId"> & { sourceOperationId: string };
export type SectionLifecycleHistory = LegacySectionLifecycleHistory | ModernSectionHistory;
export type CalloutHistory = Omit<DocumentCalloutOperation, "sourceOperationId"> & { sourceOperationId: string };
export type GifHistory = Omit<DocumentGifOperation, "sourceOperationId"> & { sourceOperationId: string };
export type DividerHistory = Omit<DocumentDividerOperation, "sourceOperationId"> & { sourceOperationId: string };
export type HeaderHistory = Omit<DocumentHeaderOperation, "sourceOperationId"> & { sourceOperationId: string };
export type StepHistory = Omit<DocumentStepOperation, "sourceOperationId"> & { sourceOperationId: string };
export type TextHistory = {
  operationId: string;
  action: "create" | "duplicate" | "delete" | "remove" | "restore";
  sourceOperationId?: string | null;
  duplicateSource?: import("@ossie/shared").DocumentBlockDuplicateSource;
  blockId: string;
  placement: DocumentBlockPlacement;
  bodyDigest: string;
  generation: number;
  revision: number;
};
export type RedactionHistory = DocumentRedactionOperation & { sourceOperationId: string };
export type AttachmentHistory = DocumentAttachmentOperation & { sourceOperationId: string };
export type RemovalHistory = DocumentRemovalOperation & { sourceOperationId: string };
export type ReplacementHistory = DocumentReplacementOperation & { sourceOperationId: string };
export type AnnotationHistory = DocumentAnnotationOperation & { sourceOperationId: string };
export type ScreenReplacementHistory = DemoScreenReplacementHistory & { operationId: string; revision: number };
