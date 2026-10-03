import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalInitialDocumentSection, canonicalDocumentSectionProposal, initialDocumentSection,
  documentSectionRecords, documentSectionPlacement, decodeDraft, type DocumentSection, type DocumentSectionPlacement, type DocumentSectionProposal,
  type DocumentSectionOperation, type DocumentSectionStatus,
} from "@ossie/shared";
import { DraftSectionLifecycleController } from "./draft-section-lifecycle-controller";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { SectionLifecycleHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentSectionPlacement, b: DocumentSectionPlacement) {
  return a.previousSectionId === b.previousSectionId && a.nextSectionId === b.nextSectionId;
}

/** Section change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftModernSectionController {
  private state = { ...initial };
  private legacyActive = false;
  private readonly legacy: DraftSectionLifecycleController;
  get view() { return this.legacyActive ? this.legacy.view : this.state; }
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentSectionProposal;
    expectedDigest: string | null;
    reviewedSection: DocumentSection | null;
    resolve: (operation: DocumentSectionOperation) => void;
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
  ) {
    this.legacy = new DraftSectionLifecycleController(contentId, generation, doc, provider, changed, authority, allowed, request);
  }
  private publish() { if (this.active) this.changed(); }
  private path(id: string) { return `/api/contents/${this.contentId}/section-operations/${id}`; }
  private async accept(value: DocumentSectionStatus, attempt: NonNullable<DraftModernSectionController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document" ||
      !Number.isSafeInteger(value.content.generation) || value.content.generation < 1 ||
      !Number.isSafeInteger(value.content.revision) || value.content.revision < 1)
      throw new Error("The Section change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error("Check this Section change in its original Draft before reopening.");
      }
      this.attempt = null;
      this.state = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit Section change." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = ["operationId", "action", "sectionId", "placement", "sectionDigest", "sourceOperationId", "generation", "revision"];
    const placementKeys = ["previousSectionId", "nextSectionId"];
    if (Object.keys(operation).length !== receiptKeys.length || receiptKeys.some(key => !Object.hasOwn(operation, key)) ||
      !operation.placement || Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
      throw new Error("The Section change receipt shape could not be confirmed.");
    const proposal = attempt.proposal;
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.sectionId !== null && operation.sectionId !== proposal.sectionId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.sectionDigest))
      throw new Error("The Section change receipt could not be confirmed.");
    const expectedDigest = attempt.expectedDigest ?? await digest(proposal.action === "delete" ? JSON.stringify(attempt.reviewedSection) : canonicalInitialDocumentSection(operation.sectionId, proposal.title!));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.sectionDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The immutable initial Section could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentSectionRecords(scratch).find(record => record.id === operation.sectionId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved Section lifecycle could not be confirmed.");
        if (!record.deleted) {
          const actualDraft = decodeDraft(bytes);
          if (actualDraft.kind !== "document" || !samePlacement(documentSectionPlacement(actualDraft, operation.sectionId), operation.placement))
            throw new Error("The saved Section position could not be confirmed.");
        }
        // Every lifecycle result retains the exact initial payload, including hidden Sections.
        if (await digest(JSON.stringify(record.section)) !== expectedDigest ||
          (proposal.action === "create" && JSON.stringify(record.section) !== JSON.stringify(initialDocumentSection(operation.sectionId, proposal.title!))))
          throw new Error("The saved initial Section could not be confirmed.");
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
      this.state = { ...initial, error: "This Section change was confirmed in an earlier Draft. Reopen the current Draft." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (this.roomCurrent())
      Y.applyUpdate(this.doc, bytes, this.provider);
    this.attempt = null;
    this.state = { ...initial };
    attempt.resolve(operation);
    this.publish();
  }
  private async failure(reason: unknown, attempt: NonNullable<DraftModernSectionController["attempt"]>, checking: boolean) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.attempt = null;
      this.state = { ...initial };
      attempt.reject(reason);
      this.denied();
      return;
    }
    const uncertain = checking || !(reason instanceof ApiError) || !reason.status || reason.status >= 500;
    if (!uncertain) {
      this.attempt = null;
      attempt.reject(reason);
    }
    this.state = {
      pending: false, unknown: uncertain, conflict: !uncertain && reason instanceof ApiError && reason.status === 409,
      error: reason instanceof Error ? reason.message : "The Section change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftModernSectionController["attempt"]>) {
    try {
      const value = await this.request<DocumentSectionStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentSectionProposal, expectedDigest: string | null, reviewedSection: DocumentSection | null = null) {
    if (!this.active || this.legacyActive || this.attempt || this.view.pending) throw new Error("Resolve the current Section change first.");
    const sequence = ++this.sequence;
    this.state = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence) throw new Error("The Draft room closed.");
      if (current.content.id !== this.contentId || current.content.kind !== "document" || !Number.isSafeInteger(current.content.revision) || current.content.revision < 1 || current.content.generation !== this.generation) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        await this.authority();
        throw new Error("The Draft changed. Reopen its current generation before changing a Section.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentSectionProposal(proposal);
      return await new Promise<DocumentSectionOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, reviewedSection, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.state.pending = false;
        this.state.error = reason instanceof Error ? reason.message : "The Section change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  create(title: string, placement: DocumentSectionPlacement) {
    const gap = structuredClone(placement);
    return this.submit(current => ({
      generation: this.generation, action: "create", sectionId: null, title: title.trim(), placement: gap,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(sectionId: string) {
    if (!this.active || this.legacyActive || this.attempt || this.view.pending) throw new Error("Resolve the current Section change first.");
    const sequence = ++this.sequence;
    this.state = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence) throw new Error("The Draft room closed.");
      if (current.content.id !== this.contentId || current.content.kind !== "document" || current.draft.kind !== "document" || !Number.isSafeInteger(current.content.revision) || current.content.revision < 1 || current.content.generation !== this.generation) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        await this.authority();
        throw new Error("Reopen the current generation before reviewing Section deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.find(section => section.id === sectionId);
      if (!target) throw new Error("This Section is no longer available.");
      if (current.draft.sections.length < 2) throw new Error("Keep at least one Section in this Document.");
      return { draft: current.draft, revision: current.content.revision, placement: documentSectionPlacement(current.draft, sectionId) };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original read failure. */ }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) { this.state.pending = false; this.publish(); }
    }
  }
  delete(sectionId: string, placement: DocumentSectionPlacement, expectedRevision: number, reviewedSection: DocumentSection) {
    // Freeze all reviewed optional fields before native flush or authoritative reads.
    const snapshot = structuredClone(reviewedSection), gap = structuredClone(placement);
    if (snapshot.id !== sectionId) throw new Error("Review the exact Section before deleting it.");
    return this.submit(() => ({
      generation: this.generation, action: "delete", sectionId, title: null, placement: gap,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null, snapshot);
  }
  inverse(entry: SectionLifecycleHistory, direction: "undo" | "redo", latest: string) {
    entry = structuredClone(entry);
    if ("titleDigest" in entry) {
      if (!this.active || this.legacyActive || this.attempt || this.state.pending) throw new Error("Resolve the current Section change first.");
      this.legacyActive = true;
      return this.legacy.inverse(entry, direction, latest).finally(() => { this.legacyActive = false; this.publish(); });
    }
    return this.submit(() => ({
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      sectionId: entry.sectionId, title: null, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId, expectedOperationId: latest,
    }), entry.sectionDigest);
  }
  async check() {
    if (this.legacyActive) return this.legacy.check();
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.state.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentSectionStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, true); }
    finally {
      if (this.active && this.attempt === attempt) { this.state.pending = false; this.publish(); }
    }
  }
  dismissError() {
    if (this.legacyActive) { this.legacy.dismissError(); return; }
    if (!this.attempt && !this.view.pending) { this.state = { ...initial }; this.publish(); }
  }
  destroy() {
    this.legacy.destroy();
    this.active = false;
    this.sequence++;
    this.attempt?.reject(new Error("The Draft room closed."));
    this.attempt = null;
    this.state = { ...initial };
  }
}
