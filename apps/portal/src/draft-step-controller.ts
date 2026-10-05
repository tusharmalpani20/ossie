import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  copiedDocumentBlock, canonicalInitialDocumentStep, canonicalDocumentStepProposal, initialDocumentStep,
  documentStepRecords, documentBlockPlacement, decodeDraft, type DocumentStep, type DocumentBlockPlacement, type DocumentStepProposal,
  type DocumentStepOperation, type DocumentStepStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { StepHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentBlockPlacement, b: DocumentBlockPlacement) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}

/** Step change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftStepController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentStepProposal;
    expectedDigest: string | null;
    reviewedStep: DocumentStep | null;
    resolve: (operation: DocumentStepOperation) => void;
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
    private readonly roomCurrent: () => boolean = allowed,
    private readonly olderGeneration: () => void = () => { },
  ) { }
  private publish() { if (this.active) this.changed(); }
  private path(id: string) { return `/api/contents/${this.contentId}/step-operations/${id}`; }
  private async accept(value: DocumentStepStatus, attempt: NonNullable<DraftStepController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document")
      throw new Error("The Step change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error("Check this insertion in its original Draft before reopening.");
      }
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit Step change." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = ["operationId", "action", "stepId", "placement", "stepDigest", "sourceOperationId", "generation", "revision"];
    if (attempt.proposal.action === "duplicate") {
      if (Object.getPrototypeOf(operation) !== Object.prototype) throw new Error("The duplicate receipt shape could not be confirmed.");
      receiptKeys.push("duplicateSource");
    }
    const placementKeys = ["sectionId", "previousBlockId", "nextBlockId"];
    if (Object.keys(operation).length !== receiptKeys.length || receiptKeys.some(key => !Object.hasOwn(operation, key)) ||
      !operation.placement || Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
      throw new Error("The Step change receipt shape could not be confirmed.");
    const proposal = attempt.proposal;
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.stepId !== null && operation.stepId !== proposal.stepId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.stepDigest))
      throw new Error("The Step change receipt could not be confirmed.");
    let expectedDigest: string;
    if (proposal.action === "duplicate") {
      const source = attempt.reviewedStep, provenance = operation.duplicateSource;
      const keys = ["blockId", "blockDigest", "annotationIds"];
      if (!source || !provenance || Object.getPrototypeOf(provenance) !== Object.prototype ||
        Object.keys(provenance).length !== keys.length || keys.some(key => !Object.hasOwn(provenance, key)) ||
        provenance.blockId !== source.id || !/^[0-9a-f]{64}$/.test(provenance.blockDigest) ||
        !Array.isArray(provenance.annotationIds) || provenance.annotationIds.length > 200 ||
        operation.stepId === source.id)
        throw new Error("The Step duplicate provenance could not be confirmed.");
      const copy = copiedDocumentBlock(source, operation.stepId, provenance.annotationIds);
      if (provenance.blockDigest !== await digest(JSON.stringify(source)))
        throw new Error("The reviewed Step source could not be confirmed.");
      expectedDigest = await digest(JSON.stringify(copy));
    } else expectedDigest = attempt.expectedDigest ?? await digest(proposal.action === "delete" ? JSON.stringify(attempt.reviewedStep) : canonicalInitialDocumentStep(operation.stepId, proposal.title!));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.stepDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The immutable initial Step could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentStepRecords(scratch).find(record => record.id === operation.stepId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved Step lifecycle could not be confirmed.");
        if (!record.deleted) {
          const actualDraft = decodeDraft(bytes);
          if (actualDraft.kind !== "document" || !samePlacement(documentBlockPlacement(actualDraft, operation.stepId), operation.placement))
            throw new Error("The saved Step position could not be confirmed.");
        }
        if (proposal.action === "duplicate") {
          const actual = decodeDraft(bytes);
          if (actual.kind !== "document" || !samePlacement(documentBlockPlacement(actual, operation.stepId), operation.placement))
            throw new Error("The saved Step copy position could not be confirmed.");
          const source = actual.sections.flatMap(section => section.blocks).find(block => block.id === attempt.reviewedStep!.id);
          if (JSON.stringify(source) !== JSON.stringify(attempt.reviewedStep))
            throw new Error("The saved Step duplication source could not be confirmed.");
        }
        // Every lifecycle result retains the exact initial payload, including hidden Steps.
        if (await digest(JSON.stringify(record.step)) !== expectedDigest ||
          (proposal.action === "create" && JSON.stringify(record.step) !== JSON.stringify(initialDocumentStep(operation.stepId, proposal.title!))))
          throw new Error("The saved initial Step could not be confirmed.");
      } finally { scratch.destroy(); }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old creation into the facade: authority is asynchronous,
      // so the old room may still look live while that read is in flight.
      this.olderGeneration();
      try { await this.authority(); } catch { /* The immutable receipt still confirms the earlier outcome. */ }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = { ...initial, error: "This Step change was confirmed in an earlier Draft. Reopen the current Draft." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (this.roomCurrent())
      Y.applyUpdate(this.doc, bytes, this.provider);
    this.attempt = null;
    this.view = { ...initial };
    attempt.resolve(operation);
    this.publish();
  }
  private async failure(reason: unknown, attempt: NonNullable<DraftStepController["attempt"]>, checking: boolean) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.attempt = null;
      this.view = { ...initial };
      attempt.reject(reason);
      this.denied();
      return;
    }
    const uncertain = checking || !(reason instanceof ApiError) || !reason.status || reason.status >= 500;
    if (!uncertain) {
      this.attempt = null;
      attempt.reject(reason);
    }
    this.view = {
      pending: false, unknown: uncertain, conflict: !uncertain && reason instanceof ApiError && reason.status === 409,
      error: reason instanceof Error ? reason.message : "The Step change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftStepController["attempt"]>) {
    try {
      const value = await this.request<DocumentStepStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentStepProposal, expectedDigest: string | null, reviewedStep: DocumentStep | null = null) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Step change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence) throw new Error("The Draft room closed.");
      if (current.content.id !== this.contentId || current.content.kind !== "document" || current.content.generation !== this.generation) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        await this.authority();
        throw new Error("The Draft changed. Reopen its current generation before adding a Step.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentStepProposal({ contentId: this.contentId, ...proposal });
      return await new Promise<DocumentStepOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, reviewedStep, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The Step change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  create(title: string, placement: DocumentBlockPlacement) {
    return this.submit(current => ({
      generation: this.generation, action: "create", stepId: null, title: title.trim(), placement,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(stepId: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Step change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence) throw new Error("The Draft room closed.");
      if (current.content.id !== this.contentId || current.content.kind !== "document" || current.draft.kind !== "document" || current.content.generation !== this.generation) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        await this.authority();
        throw new Error("Reopen the current generation before reviewing Step deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === stepId);
      if (!target || target.type !== "step") throw new Error("This Step is no longer available.");
      return { draft: current.draft, revision: current.content.revision, placement: documentBlockPlacement(current.draft, stepId) };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original read failure. */ }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) { this.view.pending = false; this.publish(); }
    }
  }
  delete(stepId: string, placement: DocumentBlockPlacement, expectedRevision: number, reviewedStep: DocumentStep) {
    // Freeze all reviewed optional fields before native flush or authoritative reads.
    const snapshot = structuredClone(reviewedStep);
    if (snapshot.id !== stepId || snapshot.type !== "step") throw new Error("Review the exact Step before deleting it.");
    return this.submit(() => ({
      generation: this.generation, action: "delete", stepId, title: null, placement,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null, snapshot);
  }
  /** Copy literal reviewed content; fresh authority must retain the exact source and revision. */
  duplicate(source: DocumentStep, placement: DocumentBlockPlacement, revision: number) {
    const snapshot = structuredClone(source), destination = structuredClone(placement);
    if (snapshot.type !== "step") throw new Error("Review the exact Step before duplicating it.");
    return this.submit(current => {
      const visible = current.draft.kind === "document" ? current.draft.sections.flatMap(section => section.blocks).find(block => block.id === snapshot.id) : null;
      if (current.content.revision !== revision || JSON.stringify(visible) !== JSON.stringify(snapshot))
        throw new Error("The reviewed Step changed. Review it before duplicating.");
      const section = current.draft.kind === "document" ? current.draft.sections.find(section => section.id === destination.sectionId) : null;
      const order = section?.blocks.map(block => block.id) ?? [], index = destination.nextBlockId === null ? order.length : order.indexOf(destination.nextBlockId);
      if (!section || index < 0 || (order[index - 1] ?? null) !== destination.previousBlockId || (order[index] ?? null) !== destination.nextBlockId)
        throw new Error("Review the current Step destination before duplicating.");
      return { generation: this.generation, action: "duplicate", stepId: snapshot.id, title: null,
        placement: destination, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
    }, null, snapshot);
  }
  inverse(entry: StepHistory, direction: "undo" | "redo", latest: string) {
    return this.submit(() => ({
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      stepId: entry.stepId, title: null, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId, expectedOperationId: latest,
    }), entry.stepDigest);
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentStepStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, true); }
    finally {
      if (this.active && this.attempt === attempt) { this.view.pending = false; this.publish(); }
    }
  }
  dismissError() {
    if (!this.attempt && !this.view.pending) { this.view = { ...initial }; this.publish(); }
  }
  destroy() {
    this.active = false;
    this.sequence++;
    this.attempt?.reject(new Error("The Draft room closed."));
    this.attempt = null;
    this.view = { ...initial };
  }
}
