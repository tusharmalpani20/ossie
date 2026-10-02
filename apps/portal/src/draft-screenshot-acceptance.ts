import * as Y from "yjs";
import type {
  DocumentHistoryContext,
  DocumentAnnotationStatus,
  DocumentReplacementStatus,
  DocumentRemovalStatus,
  DocumentAttachmentStatus,
  DocumentRedactionStatus,
} from "@ossie/shared";
import type { DraftSessionHistory } from "./draft-session-history";

type ScreenshotRoom = {
  content: Pick<DocumentHistoryContext, "id" | "projectId" | "generation">;
  doc: Y.Doc;
  provider: unknown;
  history: DraftSessionHistory;
  denied: boolean;
  stale: boolean;
  check: () => Promise<void>;
};
type Receipt<T> = {
  content: DocumentHistoryContext;
  stateBase64: string;
  operation: T | null;
};

/** Controllers validate receipts; the live room owns application and actor registration. */
export function createScreenshotAcceptance(
  getRoom: () => ScreenshotRoom | null,
  expected: Pick<DocumentHistoryContext, "id" | "projectId" | "generation">,
) {
  async function accept<T>(
    value: Receipt<T>,
    register: (history: DraftSessionHistory, operation: T) => void,
  ) {
    const room = getRoom();
    if (!room || room.denied) return;
    // A late callback must never use a room recreated for another generation/context.
    if (
      room.content.id !== expected.id ||
      room.content.projectId !== expected.projectId ||
      room.content.generation !== expected.generation
    ) return;
    if (
      value.content.id !== expected.id ||
      value.content.projectId !== expected.projectId ||
      value.content.kind !== "document"
    ) throw new Error("This screenshot result is unavailable.");
    if (value.content.generation !== expected.generation) {
      await room.check();
      return;
    }
    if (room.stale) return;
    const bytes = Uint8Array.from(atob(value.stateBase64), character => character.charCodeAt(0));
    Y.applyUpdate(room.doc, bytes, room.provider);
    if (value.operation) register(room.history, value.operation);
  }
  return {
    acceptAnnotationState: (value: DocumentAnnotationStatus) =>
      accept(value, (history, operation) => history.confirmAnnotation(operation)),
    acceptReplacementState: (value: DocumentReplacementStatus) =>
      accept(value, (history, operation) => history.confirmReplacement(operation)),
    acceptRemovalState: (value: DocumentRemovalStatus) =>
      accept(value, (history, operation) => history.confirmRemoval(operation)),
    acceptAttachmentState: (value: DocumentAttachmentStatus) =>
      accept(value, (history, operation) => history.confirmAttachment(operation)),
    acceptRedactionState: (value: DocumentRedactionStatus) =>
      accept(value, (history, operation) => history.confirmRedaction(operation)),
  };
}
