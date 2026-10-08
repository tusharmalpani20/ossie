import {
  canonicalAttachmentProposal,
  canonicalAttachmentBaseline,
  canonicalAttachmentState,
  type DocumentAttachmentReview,
  type DocumentAttachmentProposal,
  type DocumentAttachmentStatus,
  type DocumentAttachmentOutcome,
} from "@ossie/shared";
import { attachmentStateDigest } from "./attachment-outcome";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";
export type AttachmentCandidate = Pick<
  DocumentAttachmentProposal,
  "altText" | "decorative"
>;
export type AttachmentSaveView = {
  phase:
  "loading" | "ready" | "pending" | "unknown" | "failed" | "stale" | "saved";
  review: DocumentAttachmentReview | null;
  error: string;
  checking: boolean;
  outcome: DocumentAttachmentStatus | null;
  currentMatches: boolean;
};
export class AttachmentSaveController {
  view: AttachmentSaveView = {
    phase: "loading",
    review: null,
    error: "",
    checking: false,
    outcome: null,
    currentMatches: false,
  };
  private active = true;
  private sequence = 0;
  private reviewedCaptureOperationId: string | undefined;
  private attempt: {
    id: string;
    proposal: DocumentAttachmentProposal;
    digest: string;
  } | null = null;
  constructor(
    private contentId: string,
    private generation: number,
    private stepId: string,
    private changed: () => void,
    private authority: () => Promise<"allowed" | "stale" | "denied">,
    private accepted: (
      value: DocumentAttachmentStatus,
    ) => Promise<void> | void,
    private request: typeof api = api,
    private denied: () => void = () => { },
  ) { }
  get blocked() {
    return this.view.phase === "pending" || this.view.phase === "unknown";
  }
  private publish(values: Partial<AttachmentSaveView>) {
    if (this.active) {
      this.view = { ...this.view, ...values };
      this.changed();
    }
  }
  clear() {
    this.sequence++;
    this.attempt = null;
    this.reviewedCaptureOperationId = undefined;
    this.view = {
      phase: "loading",
      review: null,
      error: "",
      checking: false,
      outcome: null,
      currentMatches: false,
    };
    this.changed();
  }
  destroy() {
    this.active = false;
    this.sequence++;
    this.attempt = null;
    this.reviewedCaptureOperationId = undefined;
    this.view = {
      phase: "loading",
      review: null,
      error: "",
      checking: false,
      outcome: null,
      currentMatches: false,
    };
  }
  private async classify(
    failure: unknown,
    sequence: number,
    unresolved = false,
  ) {
    if (failure instanceof ApiError && failure.status === 401) {
      this.clear();
      this.denied();
      return true;
    }
    if (
      failure instanceof ApiError &&
      [401, 403, 404, 409, 410].includes(failure.status)
    ) {
      const result = await this.authority();
      if (!this.active || sequence !== this.sequence) return true;
      if (result === "denied") {
        this.clear();
        return true;
      }
      if (result === "stale") {
        if (!unresolved) this.attempt = null;
        this.publish({
          phase: unresolved ? "unknown" : "stale",
          checking: false,
          error: unresolved
            ? "The Draft was replaced. Check the exact attachment outcome before discarding or reopening the current Draft."
            : "The Draft was replaced. This candidate cannot be applied to it. Discard it and reopen the current Draft.",
        });
        return true;
      }
    }
    return false;
  }
  async review(attachmentAssetId: string, captureOperationId?: string) {
    if (!this.active || this.blocked) return;
    const sequence = ++this.sequence;
    this.reviewedCaptureOperationId = undefined;
    this.publish({ phase: "loading", error: "", outcome: null });
    try {
      if (captureOperationId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(captureOperationId))
        throw new Error("This capture attachment reference is unavailable.");
      const value = await this.request<DocumentAttachmentReview>(
        `/api/contents/${this.contentId}/steps/${this.stepId}/attachment-review?generation=${this.generation}&attachmentAssetId=${encodeURIComponent(attachmentAssetId)}${captureOperationId !== undefined ? `&captureOperationId=${encodeURIComponent(captureOperationId)}` : ""}`,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (
        value.content.id !== this.contentId ||
        value.content.kind !== "document" ||
        value.content.generation !== this.generation ||
        value.step.id !== this.stepId ||
        value.attachment.id !== attachmentAssetId ||
        value.step.assetId !== null ||
        (captureOperationId === undefined
          ? Object.hasOwn(value, "captureOperationId") || "captureOperationId" in value
          : !Object.hasOwn(value, "captureOperationId") || value.captureOperationId !== captureOperationId)
      )
        throw new Error("This Step attachment review is unavailable.");
      // Keep the reviewed reference private; staged alt/purpose fields cannot replace it.
      this.reviewedCaptureOperationId = captureOperationId;
      this.publish({ phase: "ready", review: structuredClone(value), error: "" });
    } catch (failure) {
      if (!this.active || sequence !== this.sequence) return;
      try {
        if (await this.classify(failure, sequence)) return;
      } catch (reason) {
        failure = reason;
      }
      if (this.active && sequence === this.sequence)
        this.publish({ phase: "failed", error: contentError(failure) });
    }
  }
  private async accept(value: DocumentAttachmentStatus, sequence: number) {
    const attempt = this.attempt;
    if (!attempt)
      throw new Error("The attachment outcome could not be confirmed.");
    if (
      value.content.id !== this.contentId ||
      value.content.kind !== "document" ||
      value.draft.kind !== "document"
    )
      throw new Error("The attachment response could not be confirmed.");
    if (
      value.operation &&
      (value.operation.operationId !== attempt.id ||
        value.operation.stepId !== this.stepId ||
        value.operation.assetId !== attempt.proposal.attachmentAssetId ||
        value.operation.generation !== this.generation)
    )
      throw new Error("The attachment receipt could not be confirmed.");
    if (!value.operation) {
      this.attempt = null;
      this.publish({
        phase: "failed",
        checking: false,
        error:
          "This operation has no saved attachment receipt. Review the current Step before another explicit Attach.",
      });
      return;
    }
    if (!Number.isSafeInteger(value.operation.revision) || value.operation.revision < 1 ||
      !/^[0-9a-f]{64}$/.test(value.operation.stateDigest)) throw new Error("The attachment receipt could not be confirmed.");
    // The exact proposal determines the saved result even for a legacy receipt
    // without Undo eligibility, or when the current Step has changed afterward.
    const proposedAfter = canonicalAttachmentState({
      assetId: attempt.proposal.attachmentAssetId, annotations: [],
      altText: attempt.proposal.altText, decorative: attempt.proposal.decorative,
    });
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(proposedAfter));
    const immutableDigest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
    if (immutableDigest !== value.operation.stateDigest)
      throw new Error("The immutable attachment result could not be confirmed.");
    const history = value.operation.history;
    if (history) {
      const reviewed = this.view.review?.step;
      const before = canonicalAttachmentBaseline(history.before);
      const after = canonicalAttachmentState(history.after);
      if (!reviewed || before !== canonicalAttachmentBaseline({
        assetId: null, annotations: [], altText: reviewed.altText, decorative: false,
      }) || after !== proposedAfter)
        throw new Error("The attachment history snapshots could not be confirmed.");
    }
    const digest =
      value.content.generation === this.generation
        ? await attachmentStateDigest(value, this.stepId)
        : null;
    if (!this.active || sequence !== this.sequence) return;
    const target = value.draft.sections
      ?.flatMap((section) => section.blocks)
      .find((block) => block.id === this.stepId);
    const currentMatches =
      value.content.generation === this.generation &&
      target?.type === "step" &&
      target.assetId === value.operation.assetId &&
      digest === value.operation.stateDigest;
    const confirmedReset =
      target?.type === "step" &&
      target.annotations.length === 0 &&
      !Object.hasOwn(target, "crop") &&
      target.altText === attempt.proposal.altText &&
      (attempt.proposal.decorative
        ? target.decorative === true
        : !Object.hasOwn(target, "decorative"));
    if (
      value.content.generation === this.generation &&
      (value.content.revision < value.operation.revision ||
        (value.content.revision === value.operation.revision &&
          (!currentMatches || !confirmedReset)))
    )
      throw new Error("The attachment image result could not be confirmed.");
    // A receipt remains authoritative after Restore; only its current-generation state may be applied.
    if (value.content.generation === this.generation)
      await this.accepted(value);
    if (!this.active || sequence !== this.sequence) return;
    this.attempt = null;
    this.publish({
      phase: "saved",
      outcome: value,
      currentMatches,
      checking: false,
      error: "",
    });
  }
  async save(staged: AttachmentCandidate) {
    const reviewed = this.view.review;
    if (
      !this.active ||
      this.blocked ||
      this.view.phase !== "ready" ||
      !reviewed
    )
      return;
    const sequence = ++this.sequence;
    this.publish({ phase: "pending", error: "" });
    try {
      const proposal: DocumentAttachmentProposal = {
        altText: staged.altText,
        decorative: staged.decorative,
        confirmation: true,
        generation: this.generation,
        stepId: this.stepId,
        assetId: reviewed.step.assetId,
        baselineDigest: reviewed.baselineDigest,
        attachmentAssetId: reviewed.attachment.id,
        ...(this.reviewedCaptureOperationId !== undefined ? { captureOperationId: this.reviewedCaptureOperationId } : {}),
      };
      const encoded = new TextEncoder().encode(
        canonicalAttachmentProposal({
          contentId: this.contentId,
          ...proposal,
        }),
      );
      const bytes = await crypto.subtle.digest("SHA-256", encoded);
      if (!this.active || sequence !== this.sequence) return;
      const digest = [...new Uint8Array(bytes)]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      this.attempt = { id: crypto.randomUUID(), proposal, digest };
      const value = await this.request<DocumentAttachmentOutcome>(
        `/api/contents/${this.contentId}/attachment-operations/${this.attempt.id}`,
        proposal,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (!value.operation)
        throw new Error("The attachment result could not be confirmed.");
      await this.accept(value, sequence);
    } catch (failure) {
      if (!this.active || sequence !== this.sequence) return;
      try {
        if (await this.classify(failure, sequence)) return;
      } catch (reason) {
        failure = reason;
      }
      if (!this.active || sequence !== this.sequence) return;
      if (this.attempt && contentUnknown(failure))
        this.publish({ phase: "unknown", error: contentError(failure) });
      else {
        this.attempt = null;
        this.publish({ phase: "failed", error: contentError(failure) });
      }
    }
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.checking) return;
    const sequence = ++this.sequence;
    this.publish({ phase: "unknown", checking: true, error: "" });
    try {
      const query = new URLSearchParams({
        generation: String(this.generation),
        stepId: this.stepId,
        proposalDigest: attempt.digest,
      });
      const value = await this.request<DocumentAttachmentStatus>(
        `/api/contents/${this.contentId}/attachment-operations/${attempt.id}?${query}`,
      );
      if (!this.active || sequence !== this.sequence) return;
      await this.accept(value, sequence);
    } catch (failure) {
      if (!this.active || sequence !== this.sequence) return;
      try {
        if (await this.classify(failure, sequence, true)) return;
      } catch (reason) {
        failure = reason;
      }
      if (this.active && sequence === this.sequence)
        this.publish({
          phase: "unknown",
          checking: false,
          error: contentError(failure),
        });
    }
  }
}
