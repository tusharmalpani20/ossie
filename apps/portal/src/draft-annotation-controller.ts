import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalAnnotationHistoryProposal,
  canonicalAnnotationBaseline,
  type DocumentAnnotationHistoryProposal,
  type DocumentAnnotationHistoryOperation,
  type DocumentAnnotationHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { AnnotationHistory, HistoryDirection } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";
import { annotationDigest, annotationStepBaseline } from "./annotation-receipt";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };

/** Annotation inverses never replay automatically after an unconfirmed response. */
export class DraftAnnotationController {
  view = { ...initial };
  private active = true;
  private attempt: {
    id: string;
    proposal: DocumentAnnotationHistoryProposal;
    digest: string;
    destination: AnnotationHistory["history"];
    resolve: (value: DocumentAnnotationHistoryOperation) => void;
    reject: (reason: Error) => void;
  } | null = null;
  constructor(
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
  private publish() { if (this.active) this.changed(); }
  private async accept(value: DocumentAnnotationHistoryStatus) {
    const attempt = this.attempt;
    if (!attempt || !this.active) return;
    const operation = value.operation;
    if (value.content.id !== this.contentId || value.content.kind !== "document" || value.draft.kind !== "document")
      throw new Error("The annotation history result could not be confirmed.");
    if (!operation) {
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This annotation action has no saved receipt. Review the current Step before another explicit Undo or Redo." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (operation.operationId !== attempt.id || operation.stepId !== attempt.proposal.stepId ||
      operation.assetId !== attempt.proposal.assetId || operation.sourceOperationId !== attempt.proposal.sourceOperationId ||
      operation.action !== attempt.proposal.action || operation.generation !== this.generation ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 || !/^[0-9a-f]{64}$/.test(operation.stateDigest))
      throw new Error("The annotation history receipt could not be confirmed.");
    const destination = attempt.proposal.action === "undo" ? attempt.destination?.before : attempt.destination?.after;
    if (!destination || await annotationDigest(destination) !== operation.stateDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The annotation inverse destination could not be confirmed.");
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const actual = annotationStepBaseline(value.draft, operation.stepId, operation.assetId);
      if (!destination || canonicalAnnotationBaseline(actual) !== canonicalAnnotationBaseline(destination) ||
        await annotationDigest(actual) !== operation.stateDigest)
        throw new Error("The saved annotation inverse could not be confirmed.");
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
  private async failure(reason: unknown, attempt: NonNullable<DraftAnnotationController["attempt"]>, checking: boolean) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.destroy();
      this.denied();
      return;
    }
    const definite = !checking && reason instanceof ApiError && reason.status > 0 && reason.status < 500;
    const message = reason instanceof Error ? reason.message : "The annotation action could not be confirmed.";
    if (definite) {
      this.attempt = null;
      this.view = { ...initial, conflict: reason.status === 409, error: message };
      attempt.reject(new Error(message));
    } else this.view = { ...initial, unknown: true, error: `The annotation action is unconfirmed. Check its exact status. ${message}` };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); }
      catch { /* A failed authority read retains the existing unresolved or rejected outcome. */ }
    }
  }
  async inverse(entry: AnnotationHistory, direction: HistoryDirection, latest: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current annotation action first.");
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      await this.authority();
      if (!this.active || !this.allowed()) throw new Error("Reconnect and confirm the current Draft before reversing annotations.");
      const proposal: DocumentAnnotationHistoryProposal = {
        generation: this.generation, stepId: entry.stepId, assetId: entry.assetId,
        sourceOperationId: entry.sourceOperationId, action: direction, expectedOperationId: latest,
      };
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalAnnotationHistoryProposal({ contentId: this.contentId, ...proposal })));
      if (!this.active) throw new Error("This Draft is unavailable.");
      const digest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      return await new Promise<DocumentAnnotationHistoryOperation>((resolve, reject) => {
        const attempt = { id: crypto.randomUUID(), proposal, digest, destination: entry.history, resolve, reject };
        this.attempt = attempt;
        void this.request<DocumentAnnotationHistoryStatus>(`/api/contents/${this.contentId}/annotation-history-operations/${attempt.id}`, proposal)
          .then(value => this.accept(value))
          .catch(reason => this.failure(reason, attempt, false))
          .finally(() => { if (this.active) { this.view.pending = false; this.publish(); } });
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The annotation action failed.";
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
      const query = new URLSearchParams({ generation: String(this.generation), stepId: attempt.proposal.stepId, proposalDigest: attempt.digest });
      const value = await this.request<DocumentAnnotationHistoryStatus>(`/api/contents/${this.contentId}/annotation-history-operations/${attempt.id}?${query}`);
      if (this.active && this.attempt === attempt) await this.accept(value);
    } catch (reason) { await this.failure(reason, attempt, true); }
    finally { if (this.active) { this.view.pending = false; this.publish(); } }
  }
  dismissError() { if (!this.attempt && !this.view.pending) { this.view = { ...initial }; this.publish(); } }
  destroy() {
    this.active = false;
    this.view = { ...initial };
    this.attempt?.reject(new Error("This Draft is unavailable."));
    this.attempt = null;
  }
}
