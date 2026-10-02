import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalAnnotationHistoryProposal,
  canonicalAnnotationBaseline,
  canonicalReplacementHistoryProposal,
  canonicalRedactionHistoryProposal,
  canonicalRedactionState,
  type DocumentRedactionHistoryOperation,
  type DocumentRedactionHistoryStatus,
  canonicalReplacementState,
  canonicalRemovalHistoryProposal,
  canonicalAttachmentHistoryProposal,
  canonicalAttachmentHistoryState,
  attachmentHistoryState,
  type DocumentAttachmentHistoryOperation,
  type DocumentAttachmentHistoryStatus,
  canonicalRemovalHistoryState,
  removalHistoryState,
  replacementState,
  type DocumentRemovalHistoryState,
  type DocumentRemovalHistoryProposal,
  type DocumentRemovalHistoryOperation,
  type DocumentRemovalHistoryStatus,
  type DocumentAnnotationBaseline,
  type DocumentReplacementState,
  type DocumentReplacementHistoryOperation,
  type DocumentReplacementHistoryStatus,
  type DocumentAnnotationHistoryProposal,
  type DocumentAnnotationHistoryOperation,
  type DocumentAnnotationHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type {
  AnnotationHistory,
  ReplacementHistory,
  RemovalHistory,
  AttachmentHistory,
  RedactionHistory,
  HistoryDirection,
} from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";
import { removalStepState } from "./removal-outcome";
import { annotationStepBaseline } from "./annotation-receipt";

const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};

type Operation = DocumentAnnotationHistoryOperation |
  DocumentReplacementHistoryOperation | DocumentRemovalHistoryOperation | DocumentAttachmentHistoryOperation | DocumentRedactionHistoryOperation;
type Status = DocumentAnnotationHistoryStatus |
  DocumentReplacementHistoryStatus | DocumentRemovalHistoryStatus | DocumentAttachmentHistoryStatus | DocumentRedactionHistoryStatus;
type Destination = DocumentAnnotationBaseline | DocumentReplacementState | DocumentRemovalHistoryState;

/** Five screenshot families share exact recovery, with distinct snapshot/asset validation. */
export class DraftScreenshotHistoryController {
  view = { ...initial };
  private active = true;
  private attempt: {
    id: string;
    proposal: DocumentAnnotationHistoryProposal | DocumentRemovalHistoryProposal;
    digest: string;
    destination: Destination;
    resolve: (value: Operation) => void;
    reject: (reason: Error) => void;
  } | null = null;
  constructor(
    private readonly family: "annotation" | "replacement" | "removal" | "attachment" | "redaction",
    private readonly contentId: string,
    private readonly generation: number,
    private readonly doc: Y.Doc,
    private readonly provider: HocuspocusProvider,
    private readonly changed: () => void,
    private readonly authority: () => Promise<void>,
    private readonly allowed: () => boolean,
    private readonly flush: () => Promise<void>,
    private readonly request: typeof api = api,
    private readonly denied: () => void = () => { },
  ) { }
  private get label() {
    return this.family === "annotation" ? "annotation"
      : this.family === "replacement" ? "screenshot replacement"
        : this.family === "removal" ? "screenshot removal"
          : this.family === "attachment" ? "screenshot attachment" : "True Redaction";
  }
  private get endpoint() {
    return this.family === "annotation"
      ? "annotation-history-operations"
      : this.family === "replacement" ? "replacement-history-operations"
        : this.family === "removal" ? "removal-history-operations"
          : this.family === "attachment" ? "attachment-history-operations" : "redaction-history-operations";
  }
  private canonical(value: Destination) {
    if (this.family === "redaction") return canonicalRedactionState(replacementState(value));
    if (this.family === "attachment")
      return canonicalAttachmentHistoryState(attachmentHistoryState(value));
    if (this.family === "removal")
      return canonicalRemovalHistoryState(removalHistoryState(value));
    if (this.family === "replacement") {
      if (!("assetId" in value)) throw new Error("The replacement destination is unavailable.");
      return canonicalReplacementState(replacementState(value));
    }
    return canonicalAnnotationBaseline(value);
  }
  private async digest(value: Destination) {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(this.canonical(value)),
    );
    return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }
  private publish() {
    if (this.active) this.changed();
  }
  private async accept(value: Status) {
    const attempt = this.attempt;
    if (!attempt || !this.active) return;
    const operation = value.operation;
    if (value.content.id !== this.contentId || value.content.kind !== "document" || value.draft.kind !== "document")
      throw new Error(`The ${this.label} history result could not be confirmed.`);
    if (!operation) {
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error: `This ${this.label} action has no saved receipt. Review the current Step before another explicit Undo or Redo.`,
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (operation.operationId !== attempt.id || operation.stepId !== attempt.proposal.stepId ||
      operation.sourceOperationId !== attempt.proposal.sourceOperationId ||
      operation.action !== attempt.proposal.action || operation.generation !== this.generation ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 || !/^[0-9a-f]{64}$/.test(operation.stateDigest))
      throw new Error(`The ${this.label} history receipt could not be confirmed.`);
    const destination = attempt.destination;
    const wrongAsset = this.family !== "annotation"
      ? !("assetId" in destination) || !("sourceAssetId" in operation) ||
      operation.sourceAssetId !== attempt.proposal.assetId || operation.assetId !== destination.assetId
      : operation.assetId !== attempt.proposal.assetId;
    if (wrongAsset)
      throw new Error("The screenshot inverse asset identities could not be confirmed.");
    if (await this.digest(destination) !== operation.stateDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error(`The ${this.label} inverse destination could not be confirmed.`);
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      let actual: Destination;
      if ((this.family === "removal" || this.family === "attachment") && operation.assetId === null) {
        actual = removalStepState(value.draft, operation.stepId);
      } else {
        if (operation.assetId === null) throw new Error("This screenshot history requires an image.");
        const fields = annotationStepBaseline(value.draft, operation.stepId, operation.assetId);
        actual = this.family !== "annotation" ? { assetId: operation.assetId, ...fields } : fields;
      }
      if (this.canonical(actual) !== this.canonical(destination) || await this.digest(actual) !== operation.stateDigest)
        throw new Error(`The saved ${this.label} inverse could not be confirmed.`);
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation === this.generation) {
      const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
      Y.applyUpdate(this.doc, bytes, this.provider);
    }
    this.attempt = null;
    this.view = { ...initial };
    attempt.resolve(operation);
    this.publish();
    if (value.content.generation !== this.generation) await this.authority();
  }
  private async failure(
    reason: unknown,
    attempt: NonNullable<DraftScreenshotHistoryController["attempt"]>,
    checking: boolean,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.destroy();
      this.denied();
      return;
    }
    const definite = !checking && reason instanceof ApiError && reason.status > 0 && reason.status < 500;
    const message = reason instanceof Error ? reason.message : `The ${this.label} action could not be confirmed.`;
    if (definite) {
      this.attempt = null;
      this.view = { ...initial, conflict: reason.status === 409, error: message };
      attempt.reject(new Error(message));
    } else {
      this.view = {
        ...initial,
        unknown: true,
        error: `The ${this.label} action is unconfirmed. Check its exact status. ${message}`,
      };
    }
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); }
      catch { /* A failed authority read retains the existing unresolved or rejected outcome. */ }
    }
  }
  inverseAnnotation(entry: AnnotationHistory, direction: HistoryDirection, latest: string) {
    if (this.family !== "annotation") throw new Error("Annotation history is unavailable.");
    const destination = direction === "undo" ? entry.history?.before : entry.history?.after;
    if (!destination) throw new Error("This annotation Save has no supported history.");
    return this.submit(entry, direction, latest, entry.assetId, destination) as Promise<DocumentAnnotationHistoryOperation>;
  }
  inverseReplacement(entry: ReplacementHistory, direction: HistoryDirection, latest: string) {
    if (this.family !== "replacement") throw new Error("Replacement history is unavailable.");
    const destination = direction === "undo" ? entry.history?.before : entry.history?.after;
    const source = direction === "undo" ? entry.history?.after : entry.history?.before;
    if (!destination || !source) throw new Error("This replacement has no supported history.");
    return this.submit(entry, direction, latest, source.assetId, destination) as Promise<DocumentReplacementHistoryOperation>;
  }
  inverseRemoval(entry: RemovalHistory, direction: HistoryDirection, latest: string) {
    if (this.family !== "removal") throw new Error("Removal history is unavailable.");
    const destination = direction === "undo" ? entry.history?.before : entry.history?.after;
    const source = direction === "undo" ? entry.history?.after : entry.history?.before;
    if (!destination || !source) throw new Error("This removal has no supported history.");
    return this.submit(entry, direction, latest, source.assetId, destination) as Promise<DocumentRemovalHistoryOperation>;
  }
  inverseAttachment(entry: AttachmentHistory, direction: HistoryDirection, latest: string) {
    if (this.family !== "attachment") throw new Error("Attachment history is unavailable.");
    const destination = direction === "undo" ? entry.history?.before : entry.history?.after;
    const source = direction === "undo" ? entry.history?.after : entry.history?.before;
    if (!destination || !source) throw new Error("This attachment has no supported history.");
    return this.submit(entry, direction, latest, source.assetId, destination) as Promise<DocumentAttachmentHistoryOperation>;
  }
  inverseRedaction(entry: RedactionHistory, direction: HistoryDirection, latest: string) {
    if (this.family !== "redaction") throw new Error("True Redaction history is unavailable.");
    const destination = direction === "undo" ? entry.history?.before : entry.history?.after;
    const source = direction === "undo" ? entry.history?.after : entry.history?.before;
    if (!destination || !source) throw new Error("This True Redaction has no supported history.");
    return this.submit(entry, direction, latest, source.assetId, destination) as Promise<DocumentRedactionHistoryOperation>;
  }
  private async submit(
    entry: AnnotationHistory | ReplacementHistory | RemovalHistory | AttachmentHistory | RedactionHistory,
    direction: HistoryDirection,
    latest: string,
    assetId: string | null,
    destination: Destination,
  ) {
    if (!this.active || this.attempt || this.view.pending) throw new Error(`Resolve the current ${this.label} action first.`);
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      await this.authority();
      if (!this.active || !this.allowed()) throw new Error(`Reconnect and confirm the current Draft before reversing ${this.label}.`);
      const proposal: DocumentRemovalHistoryProposal = {
        generation: this.generation,
        stepId: entry.stepId,
        assetId,
        sourceOperationId: entry.sourceOperationId,
        action: direction,
        expectedOperationId: latest,
      };
      let canonicalProposal: string;
      if (this.family === "attachment") {
        canonicalProposal = canonicalAttachmentHistoryProposal({ contentId: this.contentId, ...proposal });
      } else if (this.family === "removal") {
        canonicalProposal = canonicalRemovalHistoryProposal({ contentId: this.contentId, ...proposal });
      } else {
        if (proposal.assetId === null) throw new Error("This screenshot history requires an image.");
        const value = { contentId: this.contentId, ...proposal, assetId: proposal.assetId };
        canonicalProposal = this.family === "annotation"
          ? canonicalAnnotationHistoryProposal(value) : this.family === "redaction"
            ? canonicalRedactionHistoryProposal(value) : canonicalReplacementHistoryProposal(value);
      }
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalProposal));
      if (!this.active) throw new Error("This Draft is unavailable.");
      const digest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      return await new Promise<Operation>((resolve, reject) => {
        const attempt = {
          id: crypto.randomUUID(),
          proposal,
          digest,
          destination: structuredClone(destination),
          resolve,
          reject,
        };
        this.attempt = attempt;
        void this.request<Status>(`/api/contents/${this.contentId}/${this.endpoint}/${attempt.id}`, proposal)
          .then(value => this.accept(value))
          .catch(reason => this.failure(reason, attempt, false))
          .finally(() => {
            if (this.active) {
              this.view.pending = false;
              this.publish();
            }
          });
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : `The ${this.label} action failed.`;
        this.publish();
      }
      throw reason;
    }
  }
  async check() {
    const attempt = this.attempt;
    if (!attempt || !this.active || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const query = new URLSearchParams({
        generation: String(this.generation),
        stepId: attempt.proposal.stepId,
        proposalDigest: attempt.digest,
      });
      const value = await this.request<Status>(`/api/contents/${this.contentId}/${this.endpoint}/${attempt.id}?${query}`);
      if (this.active && this.attempt === attempt) await this.accept(value);
    } catch (reason) {
      await this.failure(reason, attempt, true);
    } finally {
      if (this.active) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  dismissError() {
    if (!this.attempt && !this.view.pending) {
      this.view = { ...initial };
      this.publish();
    }
  }
  destroy() {
    this.active = false;
    this.view = { ...initial };
    this.attempt?.reject(new Error("This Draft is unavailable."));
    this.attempt = null;
  }
}

export type ScreenshotHistoryArguments = ConstructorParameters<typeof DraftScreenshotHistoryController> extends [unknown, ...infer Args] ? Args : never;
