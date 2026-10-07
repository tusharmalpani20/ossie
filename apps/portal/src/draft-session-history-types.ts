import type { CaptureBatchHistory } from './draft-capture-batch-history';
import type * as Y from "yjs";
import type {DemoTextNoteSaveHistory} from "./draft-demo-text-note-save-controller";
import type { DemoTextNoteHistory } from "./draft-demo-text-note-controller";
import type { DemoHighlightHistory } from "./draft-demo-highlight-controller";
import type { DemoHighlightSaveHistory } from "./draft-demo-highlight-save-controller";
import type { DemoCtaHistory } from "./draft-demo-cta-controller";
import type { DemoCtaSaveHistory } from "./draft-demo-cta-save-controller";
import type { DemoGuideHistory } from "./draft-demo-guide-controller";
import type { DemoGuideDestinationHistory } from "./draft-demo-guide-destination-controller";
import type { DemoChapterHistory } from "./draft-demo-chapter-controller";
import type { DemoScreenHistory } from "./draft-demo-screen-controller";
import type { DemoChapterMoveHistory } from "./draft-demo-chapter-move-controller";
import type { DemoScreenMoveHistory } from "./draft-demo-screen-move-controller";
import type {
  DocumentBlockPlacement, DocumentSectionPlacement, DocumentCalloutOperation,
  DocumentGifOperation, DocumentDividerOperation, DocumentHeaderOperation,
  DocumentStepOperation, DocumentRedactionOperation, DocumentAttachmentOperation,
  DocumentRemovalOperation, DocumentReplacementOperation, DocumentAnnotationOperation,
} from "@ossie/shared";
import type { DemoScreenCropHistory } from "./draft-demo-screen-crop-controller";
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
export type ScreenCropHistory = DemoScreenCropHistory & { operationId: string; revision: number };
export type ScreenReplacementHistory = DemoScreenReplacementHistory & { operationId: string; revision: number };

export type SessionHistoryEntry =
  | { type: "captureBatch"; batch: CaptureBatchHistory }
  | { type: "native"; item: Y.UndoManager["undoStack"][number] }
  | { type: "move"; move: MoveHistory }
  | { type: "text"; text: TextHistory }
  | { type: "step"; step: StepHistory }
  | { type: "demoScreenCrop"; crop: ScreenCropHistory }
  | { type: "demoScreenReplacement"; replacement: ScreenReplacementHistory }
  | { type: "demoScreen"; screen: DemoScreenHistory }
  | { type: "demoChapter"; chapter: DemoChapterHistory }
  | { type: "demoScreenMove"; move: DemoScreenMoveHistory }
  | { type: "demoChapterMove"; move: DemoChapterMoveHistory }
  | { type: "demoGuideDestination"; destination: DemoGuideDestinationHistory }
  | { type: "demoGuide"; guide: DemoGuideHistory }
  | { type: "demoCta"; cta: DemoCtaHistory }
  | { type: "demoCtaSave"; save: DemoCtaSaveHistory }
  | { type: "demoHighlight"; highlight: DemoHighlightHistory }
  | { type: "demoHighlightSave"; save: DemoHighlightSaveHistory }
  | {type: "demoTextNoteSave"; save: DemoTextNoteSaveHistory}
  | { type: "demoTextNote"; note: DemoTextNoteHistory }
  | { type: "header"; header: HeaderHistory }
  | { type: "divider"; divider: DividerHistory }
  | { type: "gif"; gif: GifHistory }
  | { type: "callout"; callout: CalloutHistory }
  | { type: "section"; section: SectionMoveHistory }
  | { type: "sectionLifecycle"; section: SectionLifecycleHistory }
  | { type: "annotation"; annotation: AnnotationHistory }
  | { type: "replacement"; replacement: ReplacementHistory }
  | { type: "removal"; removal: RemovalHistory }
  | { type: "attachment"; attachment: AttachmentHistory }
  | { type: "redaction"; redaction: RedactionHistory };
