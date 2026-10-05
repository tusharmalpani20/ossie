import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalInitialDocumentDivider, canonicalDocumentDividerProposal, initialDocumentDivider,
  copiedDocumentBlock, decodeDraft, type DocumentDivider,
  documentDividerRecords, documentBlockPlacement, type DocumentBlockPlacement, type DocumentDividerProposal,
  type DocumentDividerOperation, type DocumentDividerStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { DividerHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentBlockPlacement, b: DocumentBlockPlacement) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}

/** Divider change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDividerController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentDividerProposal;
    expectedDigest: string | null;
    reviewedDivider: DocumentDivider | null;
    resolve: (operation: DocumentDividerOperation) => void;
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
  private path(id: string) { return `/api/contents/${this.contentId}/divider-operations/${id}`; }
  private async accept(value: DocumentDividerStatus, attempt: NonNullable<DraftDividerController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document")
      throw new Error("The Divider change result is unavailable.");
    // Authorized current metadata is decisive even while immutable receipt hashing
    // is pending. Keep the exact attempt locked, but stop editing the old room now.
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        await this.authority();
        throw new Error("Check this change in its original Draft before reopening.");
      }
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit Divider change." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const proposal = attempt.proposal;
    if (proposal.action === "duplicate") {
      const keys = ["operationId", "action", "dividerId", "placement", "dividerDigest", "sourceOperationId", "duplicateSource", "generation", "revision"];
      const placementKeys = ["sectionId", "previousBlockId", "nextBlockId"];
      if (Object.getPrototypeOf(operation) !== Object.prototype || Object.keys(operation).length !== keys.length ||
        keys.some(key => !Object.hasOwn(operation, key)) || !operation.placement ||
        Object.getPrototypeOf(operation.placement) !== Object.prototype || Object.keys(operation.placement).length !== placementKeys.length ||
        placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
        throw new Error("The duplicate Divider receipt shape could not be confirmed.");
    }
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.dividerId !== null && operation.dividerId !== proposal.dividerId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.dividerDigest))
      throw new Error("The Divider change receipt could not be confirmed.");
    if (proposal.action === "duplicate") {
      const source = attempt.reviewedDivider, provenance = operation.duplicateSource;
      const keys = ["blockId", "blockDigest", "annotationIds"];
      if (!source || !provenance || Object.getPrototypeOf(provenance) !== Object.prototype ||
        Object.keys(provenance).length !== keys.length || keys.some(key => !Object.hasOwn(provenance, key)) ||
        provenance.blockId !== source.id || !/^[0-9a-f]{64}$/.test(provenance.blockDigest) ||
        !Array.isArray(provenance.annotationIds) || provenance.annotationIds.length !== 0)
        throw new Error("The Divider duplicate source could not be confirmed.");
      // Derive from our own frozen source to validate the canonical, independent copy ID.
      copiedDocumentBlock(source, operation.dividerId, provenance.annotationIds);
      if (provenance.blockDigest !== await digest(JSON.stringify(source)))
        throw new Error("The reviewed Divider source could not be confirmed.");
    }
    const expectedDigest = attempt.expectedDigest ?? await digest(canonicalInitialDocumentDivider(operation.dividerId));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.dividerDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The immutable initial Divider could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentDividerRecords(scratch).find(record => record.id === operation.dividerId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved Divider lifecycle could not be confirmed.");
        if (proposal.action === "duplicate") {
          const actual = decodeDraft(bytes);
          if (actual.kind !== "document" || !samePlacement(documentBlockPlacement(actual, operation.dividerId), proposal.placement))
            throw new Error("The saved Divider copy position could not be confirmed.");
          const source = actual.sections.flatMap(section => section.blocks).find(block => block.id === attempt.reviewedDivider!.id);
          if (JSON.stringify(source) !== JSON.stringify(attempt.reviewedDivider))
            throw new Error("The saved Divider duplication source could not be confirmed.");
        }
        // Every lifecycle result retains the exact initial payload, including hidden Dividers.
        if (await digest(JSON.stringify(record.divider)) !== expectedDigest ||
          (proposal.action === "create" && JSON.stringify(record.divider) !== JSON.stringify(initialDocumentDivider(operation.dividerId))))
          throw new Error("The saved initial Divider could not be confirmed.");
      } finally { scratch.destroy(); }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old creation into the facade: authority is asynchronous,
      // so the old room may still look live while that read is in flight.
      try { await this.authority(); } catch { /* The immutable receipt still confirms the earlier outcome. */ }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = { ...initial, error: "This Divider change was confirmed in an earlier Draft. Reopen the current Draft." };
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
  private async failure(reason: unknown, attempt: NonNullable<DraftDividerController["attempt"]>, checking: boolean) {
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
      error: reason instanceof Error ? reason.message : "The Divider change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftDividerController["attempt"]>) {
    try {
      const value = await this.request<DocumentDividerStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentDividerProposal, expectedDigest: string | null, reviewedDivider: DocumentDivider | null = null) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Divider change first.");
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
        throw new Error("The Draft changed. Reopen its current generation before changing a Divider.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentDividerProposal({ contentId: this.contentId, ...proposal });
      return await new Promise<DocumentDividerOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, reviewedDivider, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The Divider change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  create(placement: DocumentBlockPlacement) {
    return this.submit(current => ({
      generation: this.generation, action: "create", dividerId: null, placement,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  /** Freeze the reviewed source and exact Section gap before native flush or authority reads. */
  duplicate(source: DocumentDivider, placement: DocumentBlockPlacement, revision: number) {
    const snapshot = structuredClone(source), destination = structuredClone(placement);
    if (snapshot.type !== "divider") throw new Error("Review the exact Divider before duplicating it.");
    return this.submit(current => {
      const draft = current.draft;
      const visible = draft.kind === "document" ? draft.sections.flatMap(section => section.blocks).find(block => block.id === snapshot.id) : null;
      if (current.content.revision !== revision || JSON.stringify(visible) !== JSON.stringify(snapshot))
        throw new Error("The reviewed Divider changed. Review it before duplicating.");
      const section = draft.kind === "document" ? draft.sections.find(section => section.id === destination.sectionId) : null;
      const order = section?.blocks.map(block => block.id) ?? [];
      const index = destination.nextBlockId === null ? order.length : order.indexOf(destination.nextBlockId);
      if (!section || index < 0 || (order[index - 1] ?? null) !== destination.previousBlockId || (order[index] ?? null) !== destination.nextBlockId)
        throw new Error("Review the current Divider destination before duplicating.");
      return { generation: this.generation, action: "duplicate", dividerId: snapshot.id,
        placement: destination, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
    }, null, snapshot);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(dividerId: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Divider change first.");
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
        throw new Error("Reopen the current generation before reviewing Divider deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === dividerId);
      if (!target || target.type !== "divider") throw new Error("This Divider is no longer available.");
      return { draft: current.draft, revision: current.content.revision, placement: documentBlockPlacement(current.draft, dividerId) };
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
  delete(dividerId: string, placement: DocumentBlockPlacement, expectedRevision: number) {
    return this.submit(() => ({
      generation: this.generation, action: "delete", dividerId, placement,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  inverse(entry: DividerHistory, direction: "undo" | "redo", latest: string) {
    return this.submit(() => ({
      // A deletion reverses creation orientation; the entry retains its original action.
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      dividerId: entry.dividerId, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId, expectedOperationId: latest,
    }), entry.dividerDigest);
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentDividerStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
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
