import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  copiedDocumentBlock, decodeDraft, type DocumentText,
  canonicalDocumentTextProposal,
  documentTextRecords, documentBlockPlacement, type DraftBody, type DocumentBlockPlacement, type DocumentTextProposal,
  type DocumentTextOperation, type DocumentTextStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { TextHistory } from "./draft-session-history";
import type { StructureView } from "./draft-structure-controller";

export type TextProposal = DocumentTextProposal;

const initial: StructureView = { pending: false, unknown: false, conflict: false, error: "" };
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function samePlacement(a: DocumentBlockPlacement, b: DocumentBlockPlacement) {
  return a.sectionId === b.sectionId && a.previousBlockId === b.previousBlockId && a.nextBlockId === b.nextBlockId;
}

/** Text operation has strict immutable receipts and GET-only uncertain recovery. */
export class DraftTextController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DocumentTextProposal;
    expectedDigest: string | null;
    reviewedSource: DocumentText | null;
    reviewedBody: DraftBody | null;
    resolve: (operation: DocumentTextOperation) => void;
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
    private readonly request: typeof api = api,
    private readonly denied: () => void = () => { },
    private readonly roomCurrent: () => boolean = allowed,
    private readonly olderGeneration: () => void = () => { },
    private readonly flush: () => Promise<void> = async () => {
      if (!this.allowed()) throw new Error("Reconnect before changing Text.");
      this.provider.flushPendingUpdates();
      const until = Date.now() + 15000;
      while (this.provider.unsyncedChanges > 0) {
        if (!this.active || !this.allowed() || Date.now() > until) throw new Error("Text operations need server confirmation.");
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    },
  ) { }
  private publish() { if (this.active) this.changed(); }
  private path(id: string) { return `/api/contents/${this.contentId}/text-operations/${id}`; }
  private async accept(value: DocumentTextStatus, attempt: NonNullable<DraftTextController["attempt"]>) {
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.id !== this.contentId || value.content.projectId !== attempt.projectId || value.content.kind !== "document")
      throw new Error("The Text operation result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (!operation) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error("Check this insertion in its original Draft before reopening.");
      }
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: "This operation has no saved receipt. Review the current position before another explicit Text operation." };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const proposal = attempt.proposal;
    const receiptKeys = ["operationId", "action", "blockId", "placement", "bodyDigest", "sourceOperationId", "generation", "revision"];
    if (proposal.action === "duplicate") receiptKeys.push("duplicateSource");
    const placementKeys = ["sectionId", "previousBlockId", "nextBlockId"];
    if (Object.keys(operation).length !== receiptKeys.length || receiptKeys.some(key => !Object.hasOwn(operation, key)) ||
      !operation.placement || Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some(key => !Object.hasOwn(operation.placement, key)))
      throw new Error("The Text operation receipt shape could not be confirmed.");
    if (operation.operationId !== attempt.id || operation.generation !== this.generation ||
      operation.action !== proposal.action || operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.blockId !== null && operation.blockId !== proposal.blockId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) || operation.revision < 1 ||
      (proposal.expectedRevision !== null && operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.bodyDigest))
      throw new Error("The Text operation receipt could not be confirmed.");
    let copied: DocumentText | null = null;
    if (proposal.action === "duplicate") {
      const source = attempt.reviewedSource, metadata = operation.duplicateSource;
      if (!source || !metadata || Array.isArray(metadata) || Object.keys(metadata).length !== 3 ||
        !["blockId", "blockDigest", "annotationIds"].every(key => Object.hasOwn(metadata, key)) ||
        metadata.blockId !== source.id || metadata.blockDigest !== await digest(JSON.stringify(source)) ||
        !Array.isArray(metadata.annotationIds) || metadata.annotationIds.length !== 0)
        throw new Error("The reviewed duplication source could not be confirmed.");
      copied = copiedDocumentBlock(source, operation.blockId, []) as DocumentText;
    }
    const expectedDigest = attempt.expectedDigest ?? await digest(JSON.stringify(copied?.body ?? (proposal.action === "delete"
      ? attempt.reviewedBody : { type: "doc", content: [{ type: "markdown", text: "" }] })));
    if (!this.active || this.attempt !== attempt) return;
    if (operation.bodyDigest !== expectedDigest ||
      (value.content.generation === this.generation && value.content.revision < operation.revision))
      throw new Error("We couldn’t verify the saved Text block. Check save status to try again.");
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (value.content.generation === this.generation && value.content.revision === operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = documentTextRecords(scratch).find(record => record.id === operation.blockId);
        if (!record || !record.managed || record.deleted !== (proposal.action === "remove" || proposal.action === "delete"))
          throw new Error("The saved Text lifecycle could not be confirmed.");
        // Every lifecycle result retains the exact original action payload, including hidden Texts.
        if (await digest(JSON.stringify(record.body)) !== expectedDigest)
          throw new Error("The saved Text payload could not be confirmed.");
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
      this.view = { ...initial, error: "This Text operation was confirmed in an earlier Draft. Reopen the current Draft." };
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
  private async failure(reason: unknown, attempt: NonNullable<DraftTextController["attempt"]>, checking: boolean) {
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
      error: reason instanceof Error ? reason.message : "The Text operation outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Preserve the proposal and the original failure. */ }
    }
  }
  private async send(attempt: NonNullable<DraftTextController["attempt"]>) {
    try {
      const value = await this.request<DocumentTextStatus>(this.path(attempt.id), attempt.proposal);
      await this.accept(value, attempt);
    } catch (reason) { await this.failure(reason, attempt, false); }
  }
  private async submit(build: (current: ContentReceipt) => DocumentTextProposal, expectedDigest: string | null, reviewedBody: DraftBody | null = null, reviewedSource: DocumentText | null = null) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Text operation first.");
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
        throw new Error("The Draft changed. Reopen its current generation before changing a text.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDocumentTextProposal(proposal);
      return await new Promise<DocumentTextOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, proposal: structuredClone(proposal), expectedDigest, reviewedBody, reviewedSource, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error = reason instanceof Error ? reason.message : "The Text operation failed.";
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
      generation: this.generation, action: "create", blockId: null, placement,
      expectedRevision: current.content.revision, sourceOperationId: null, expectedOperationId: null,
    }), null);
  }
  duplicate(source: DocumentText, placement: DocumentBlockPlacement, revision: number) {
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
      return { generation: this.generation, action: "duplicate", blockId: frozen.id, placement: destination,
        expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
    }, null, null, frozen);
  }
  /** Review reads after native persistence; submit keeps this exact revision. */
  async reviewDeletion(blockId: string) {
    if (!this.active || this.attempt || this.view.pending) throw new Error("Resolve the current Text operation first.");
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
        throw new Error("Reopen the current generation before reviewing Text deletion.");
      }
      if (!this.allowed()) throw new Error("The current Draft needs fresh confirmation.");
      const target = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === blockId);
      if (!target || target.type !== "text") throw new Error("This Text is no longer available.");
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
  delete(blockId: string, placement: DocumentBlockPlacement, expectedRevision: number, reviewedBody: DraftBody) {
    // Copy before asynchronous room preparation so caller-owned JSON cannot change this review.
    const snapshot = structuredClone(reviewedBody);
    return this.submit(() => ({
      generation: this.generation, action: "delete", blockId, placement,
      expectedRevision, sourceOperationId: null, expectedOperationId: null,
    }), null, snapshot);
  }
  inverse(entry: TextHistory, direction: "undo" | "redo", latest: string) {
    return this.submit(() => ({
      generation: this.generation, action: (direction === "undo") !== (entry.action === "delete") ? "remove" : "restore",
      blockId: entry.blockId, placement: entry.placement, expectedRevision: null,
      sourceOperationId: entry.sourceOperationId ?? entry.operationId, expectedOperationId: latest,
    }), entry.bodyDigest);
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DocumentTextStatus>(`${this.path(attempt.id)}?generation=${this.generation}`);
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
