import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  copiedDocumentBlock, decodeDraft,
  canonicalInitialDocumentCallout, canonicalDocumentCalloutProposal, initialDocumentCallout,
  documentCalloutRecords, documentBlockPlacement, type DocumentCallout, type DocumentBlockPlacement, type DocumentCalloutProposal,
  type DocumentCalloutOperation, type DocumentCalloutStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { CalloutHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentBlockPlacement, b: DocumentBlockPlacement) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}

/** Callout change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftCalloutController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentCalloutProposal;
    expectedDigest: string | null;
    reviewedSource: DocumentCallout | null;
    reviewedBody: DocumentCallout["body"] | null;
    resolve: (operation: DocumentCalloutOperation) => void;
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
  private path(id: string) { return `/api/contents/${this.contentId}/callout-operations/${id}`; }
  private async accept(value: DocumentCalloutStatus, attempt: NonNullable<DraftCalloutController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document")
      throw new Error("The Callout change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error("Check this insertion in its original Draft before reopening.");
      }
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit Callout change." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const proposal = attempt.proposal;
    const receiptKeys = ["operationId", "action", "blockId", "calloutType", "placement", "blockDigest", "sourceOperationId", "generation", "revision"];
    if (proposal.action === "duplicate") receiptKeys.push("duplicateSource");
    const placementKeys = ["sectionId", "previousBlockId", "nextBlockId"];
    if (Object.keys(operation).length !== receiptKeys.length || receiptKeys.some(key => !Object.hasOwn(operation, key)) ||
      !operation.placement || Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
      throw new Error("The Callout change receipt shape could not be confirmed.");
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.calloutType !== proposal.calloutType || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.blockId !== null && operation.blockId !== proposal.blockId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.blockDigest))
      throw new Error("The Callout change receipt could not be confirmed.");
    let copied: DocumentCallout | null = null;
    if (proposal.action === "duplicate") {
      const source = attempt.reviewedSource, metadata = operation.duplicateSource;
      if (!source || !metadata || Array.isArray(metadata) || Object.keys(metadata).length !== 3 ||
        !["blockId", "blockDigest", "annotationIds"].every(key => Object.hasOwn(metadata, key)) ||
        metadata.blockId !== source.id || metadata.blockDigest !== await digest(JSON.stringify(source)) ||
        !Array.isArray(metadata.annotationIds) || metadata.annotationIds.length !== 0)
        throw new Error("The reviewed duplication source could not be confirmed.");
      copied = copiedDocumentBlock(source, operation.blockId, []) as DocumentCallout;
    }
    const expectedDigest = attempt.expectedDigest ?? await digest(copied ? JSON.stringify(copied) : proposal.action === "delete"
      ? JSON.stringify({ id: operation.blockId, type: proposal.calloutType, body: attempt.reviewedBody })
      : canonicalInitialDocumentCallout(operation.blockId, proposal.calloutType));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.blockDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The immutable reviewed Callout could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentCalloutRecords(scratch).find(record => record.id === operation.blockId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved Callout lifecycle could not be confirmed.");
        // Every lifecycle result retains the exact original action payload, including hidden Callouts.
        if (await digest(JSON.stringify(record.block)) !== expectedDigest ||
          (proposal.action === "create" && JSON.stringify(record.block) !== JSON.stringify(initialDocumentCallout(operation.blockId, proposal.calloutType))))
          throw new Error("The saved Callout payload could not be confirmed.");
        if (copied) {
          const saved = decodeDraft(Y.encodeStateAsUpdate(scratch));
          if (saved.kind !== "document") throw new Error("The saved copy is unavailable.");
          const all = saved.sections.flatMap(section => section.blocks);
          if (JSON.stringify(all.find(block => block.id === attempt.reviewedSource!.id)) !== JSON.stringify(attempt.reviewedSource) ||
            JSON.stringify(all.find(block => block.id === copied!.id)) !== JSON.stringify(copied) ||
            !samePlacement(documentBlockPlacement(saved, copied.id), proposal.placement))
            throw new Error("The saved source, copy or destination could not be confirmed.");
        }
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
      this.view = { ...initial, error: "This Callout change was confirmed in an earlier Draft. Reopen the current Draft." };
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
  private async failure(reason: unknown, attempt: NonNullable<DraftCalloutController["attempt"]>, checking: boolean) {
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
      error: reason instanceof Error ? reason.message : "The Callout change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftCalloutController["attempt"]>) {
    try {
      const value = await this.request<DocumentCalloutStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentCalloutProposal, expectedDigest: string | null, reviewedBody: DocumentCallout["body"] | null = null, reviewedSource: DocumentCallout | null = null) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Callout change first.");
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
        throw new Error("The Draft changed. Reopen its current generation before changing a callout.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentCalloutProposal({ contentId: this.contentId, ...proposal });
      return await new Promise<DocumentCalloutOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, reviewedBody, reviewedSource, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The Callout change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  create(calloutType: "tip" | "alert", placement: DocumentBlockPlacement) {
    return this.submit(current => ({
      generation: this.generation, action: "create", blockId: null, calloutType, placement,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  duplicate(source: DocumentCallout, placement: DocumentBlockPlacement, revision: number) {
    // Freeze the full review before any asynchronous native flush or authority read.
    const frozen = structuredClone(source), destination = structuredClone(placement);
    return this.submit(current => {
      if (current.draft.kind !== "document" || current.content.revision !== revision ||
        JSON.stringify(current.draft.sections.flatMap(section => section.blocks).find(block => block.id === frozen.id)) !== JSON.stringify(frozen))
        throw new Error("The duplication source changed. Review it again.");
      const section = current.draft.sections.find(section => section.id === destination.sectionId);
      const ids = section?.blocks.map(block => block.id) ?? [], index = destination.nextBlockId === null ? ids.length : ids.indexOf(destination.nextBlockId);
      if (!section || index < 0 || (ids[index - 1] ?? null) !== destination.previousBlockId || (ids[index] ?? null) !== destination.nextBlockId)
        throw new Error("The duplication destination changed. Review it again.");
      return { generation: this.generation, action: "duplicate", blockId: frozen.id, calloutType: frozen.type, placement: destination,
        expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
    }, null, null, frozen);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(blockId: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Callout change first.");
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
        throw new Error("Reopen the current generation before reviewing Callout deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === blockId);
      if (!target || (target.type !== "tip" && target.type !== "alert")) throw new Error("This Callout is no longer available.");
      return { draft: current.draft, revision: current.content.revision, placement: documentBlockPlacement(current.draft, blockId) };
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
  delete(blockId: string, calloutType: "tip" | "alert", placement: DocumentBlockPlacement, expectedRevision: number, reviewedBody: DocumentCallout["body"]) {
    // Copy before asynchronous room preparation so caller-owned JSON cannot change this review.
    const snapshot = structuredClone(reviewedBody);
    return this.submit(() => ({
      generation: this.generation, action: "delete", blockId, calloutType, placement,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null, snapshot);
  }
  inverse(entry: CalloutHistory, direction: "undo" | "redo", latest: string) {
    return this.submit(() => ({
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      blockId: entry.blockId, calloutType: entry.calloutType, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId, expectedOperationId: latest,
    }), entry.blockDigest);
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentCalloutStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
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
