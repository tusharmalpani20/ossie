import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  copiedDocumentBlock, canonicalInitialDocumentGif, canonicalDocumentGifProposal, initialDocumentGif,
  documentGifRecords, documentBlockPlacement, type DocumentBlockPlacement, type DocumentGifProposal,
  type DocumentGifOperation, type DocumentGifStatus, type DocumentGifInput, type DocumentGif, decodeDraft,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { GifHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentBlockPlacement, b: DocumentBlockPlacement) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}

/** GIF change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftGifController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentGifProposal;
    expectedDigest: string | null;
    initialGif: DocumentGifInput | null;
    reviewedGif: DocumentGif | null;
    resolve: (operation: DocumentGifOperation) => void;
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
  private path(id: string) { return `/api/contents/${this.contentId}/gif-operations/${id}`; }
  private async accept(value: DocumentGifStatus, attempt: NonNullable<DraftGifController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document")
      throw new Error("The GIF change result is unavailable.");
    // Authorized current metadata is decisive even while immutable receipt hashing
    // is pending. Keep the exact attempt locked, but stop editing the old room now.
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        await this.authority();
        throw new Error("Check this insertion in its original Draft before reopening.");
      }
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit GIF change." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = ["operationId", "action", "gifId", "placement", "gifDigest", "sourceOperationId", "generation", "revision"];
    if (attempt.proposal.action === "duplicate") {
      if (Object.getPrototypeOf(operation) !== Object.prototype) throw new Error("The duplicate receipt shape could not be confirmed.");
      receiptKeys.push("duplicateSource");
    }
    const placementKeys = ["sectionId", "previousBlockId", "nextBlockId"];
    if (Object.keys(operation).length !== receiptKeys.length || receiptKeys.some(key => !Object.hasOwn(operation, key)) ||
      !operation.placement || Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
      throw new Error("The GIF change receipt shape could not be confirmed.");
    const proposal = attempt.proposal;
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.gifId !== null && operation.gifId !== proposal.gifId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.gifDigest))
      throw new Error("The GIF change receipt could not be confirmed.");
    let expectedDigest: string;
    if (proposal.action === "duplicate") {
      const source = attempt.reviewedGif, provenance = operation.duplicateSource;
      const keys = ["blockId", "blockDigest", "annotationIds"];
      if (!source || !provenance || Object.getPrototypeOf(provenance) !== Object.prototype ||
        Object.keys(provenance).length !== keys.length || keys.some(key => !Object.hasOwn(provenance, key)) ||
        provenance.blockId !== source.id || !/^[0-9a-f]{64}$/.test(provenance.blockDigest) ||
        !Array.isArray(provenance.annotationIds) || provenance.annotationIds.length > 200 ||
        operation.gifId === source.id)
        throw new Error("The GIF duplicate provenance could not be confirmed.");
      const copy = copiedDocumentBlock(source, operation.gifId, provenance.annotationIds);
      if (provenance.blockDigest !== await digest(JSON.stringify(source)))
        throw new Error("The reviewed GIF source could not be confirmed.");
      expectedDigest = await digest(JSON.stringify(copy));
    } else expectedDigest = attempt.expectedDigest ?? await digest(canonicalInitialDocumentGif(operation.gifId, attempt.initialGif!));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.gifDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("The immutable initial GIF could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentGifRecords(scratch).find(record => record.id === operation.gifId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved GIF lifecycle could not be confirmed.");
        if (proposal.action === "duplicate") {
          const actual = decodeDraft(bytes);
          if (actual.kind !== "document" || !samePlacement(documentBlockPlacement(actual, operation.gifId), operation.placement))
            throw new Error("The saved GIF copy position could not be confirmed.");
          const source = actual.sections.flatMap(section => section.blocks).find(block => block.id === attempt.reviewedGif!.id);
          if (JSON.stringify(source) !== JSON.stringify(attempt.reviewedGif))
            throw new Error("The saved GIF duplication source could not be confirmed.");
        }
        // Every lifecycle result retains the exact initial payload, including hidden Gifs.
        if (await digest(JSON.stringify(record.gif)) !== expectedDigest ||
          (proposal.action === "create" && JSON.stringify(record.gif) !== JSON.stringify(initialDocumentGif(operation.gifId, attempt.initialGif!))))
          throw new Error("The saved initial GIF could not be confirmed.");
      } finally { scratch.destroy(); }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old creation into the facade: authority is asynchronous,
      // so the old room may still look live while that read is in flight.
      try { await this.authority(); } catch { /* The immutable receipt still confirms the earlier outcome. */ }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = { ...initial, error: "This GIF change was confirmed in an earlier Draft. Reopen the current Draft." };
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
  private async failure(reason: unknown, attempt: NonNullable<DraftGifController["attempt"]>, checking: boolean) {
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
      error: reason instanceof Error ? reason.message : "The GIF change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftGifController["attempt"]>) {
    try {
      const value = await this.request<DocumentGifStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentGifProposal, expectedDigest: string | null, initialGif: DocumentGifInput | null, reviewedGif: DocumentGif | null = null) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current GIF change first.");
    // Freeze reviewed media identity before flushing or reading current authority.
    const snapshot = initialGif ? structuredClone(initialGif) : null;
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
        throw new Error("The Draft changed. Reopen its current generation before changing a GIF.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentGifProposal({ contentId: this.contentId, ...proposal });
      return await new Promise<DocumentGifOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, initialGif: snapshot, reviewedGif, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The GIF change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  create(gif: DocumentGifInput, placement: DocumentBlockPlacement) {
    return this.submit(current => ({
      generation: this.generation, action: "create", gifId: null, gif, placement,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null, gif);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(gifId: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current GIF change first.");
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
        throw new Error("Reopen the current generation before reviewing GIF deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === gifId);
      if (!target || target.type !== "gif") throw new Error("This GIF is no longer available.");
      return { draft: current.draft, revision: current.content.revision, placement: documentBlockPlacement(current.draft, gifId) };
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
  delete(gifId: string, placement: DocumentBlockPlacement, expectedRevision: number, reviewedGif: DocumentGifInput) {
    return this.submit(() => ({
      generation: this.generation, action: "delete", gifId, gif: null, placement,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null, reviewedGif);
  }
  /** Copy literal reviewed content; fresh authority must retain the exact source and revision. */
  duplicate(source: DocumentGif, placement: DocumentBlockPlacement, revision: number) {
    const snapshot = structuredClone(source), destination = structuredClone(placement);
    if (snapshot.type !== "gif") throw new Error("Review the exact GIF before duplicating it.");
    return this.submit(current => {
      const visible = current.draft.kind === "document" ? current.draft.sections.flatMap(section => section.blocks).find(block => block.id === snapshot.id) : null;
      if (current.content.revision !== revision || JSON.stringify(visible) !== JSON.stringify(snapshot))
        throw new Error("The reviewed GIF changed. Review it before duplicating.");
      const section = current.draft.kind === "document" ? current.draft.sections.find(section => section.id === destination.sectionId) : null;
      const order = section?.blocks.map(block => block.id) ?? [], index = destination.nextBlockId === null ? order.length : order.indexOf(destination.nextBlockId);
      if (!section || index < 0 || (order[index - 1] ?? null) !== destination.previousBlockId || (order[index] ?? null) !== destination.nextBlockId)
        throw new Error("Review the current GIF destination before duplicating.");
      return { generation: this.generation, action: "duplicate", gifId: snapshot.id, gif: null,
        placement: destination, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
    }, null, null, snapshot);
  }
  inverse(entry: GifHistory, direction: "undo" | "redo", latest: string) {
    return this.submit(() => ({
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      gifId: entry.gifId, gif: null, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId, expectedOperationId: latest,
    }), entry.gifDigest, null);
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentGifStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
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
