import {
  canonicalReplacementProposal,
  canonicalReplacementState,
  type DocumentReplacementReview,
  type DocumentReplacementProposal,
  type DocumentReplacementStatus,
  type DocumentReplacementOutcome,
} from "@ossie/shared";
import { replacementStateDigest } from "./replacement-outcome";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";
export type ReplacementCandidate = Pick<
  DocumentReplacementProposal,
  "altText" | "decorative"
>;
export type ReplacementSaveView = {
  phase:
  "loading" | "ready" | "pending" | "unknown" | "failed" | "stale" | "saved";
  review: DocumentReplacementReview | null;
  error: string;
  checking: boolean;
  outcome: DocumentReplacementStatus | null;
  currentMatches: boolean;
};
export class ReplacementSaveController {
  view: ReplacementSaveView = {
    phase: "loading",
    review: null,
    error: "",
    checking: false,
    outcome: null,
    currentMatches: false,
  };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    proposal: DocumentReplacementProposal;
    digest: string;
  } | null = null;
  constructor(
    private contentId: string,
    private generation: number,
    private stepId: string,
    private changed: () => void,
    private authority: () => Promise<"allowed" | "stale" | "denied">,
    private accepted: (
      value: DocumentReplacementStatus,
    ) => Promise<void> | void,
    private request: typeof api = api,
    private denied: () => void = () => { },
  ) { }
  get blocked() {
    return this.view.phase === "pending" || this.view.phase === "unknown";
  }
  private publish(values: Partial<ReplacementSaveView>) {
    if (this.active) {
      this.view = { ...this.view, ...values };
      this.changed();
    }
  }
  clear() {
    this.sequence++;
    this.attempt = null;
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
            ? "The Draft was replaced. Check the exact replacement outcome before discarding or reopening the current Draft."
            : "The Draft was replaced. This candidate cannot be applied to it. Discard it and reopen the current Draft.",
        });
        return true;
      }
    }
    return false;
  }
  async review(replacementAssetId: string) {
    if (!this.active || this.blocked) return;
    const sequence = ++this.sequence;
    this.publish({ phase: "loading", error: "", outcome: null });
    try {
      const value = await this.request<DocumentReplacementReview>(
        `/api/contents/${this.contentId}/steps/${this.stepId}/replacement-review?generation=${this.generation}&replacementAssetId=${encodeURIComponent(replacementAssetId)}`,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (
        value.content.id !== this.contentId ||
        value.content.kind !== "document" ||
        value.content.generation !== this.generation ||
        value.step.id !== this.stepId ||
        value.replacement.id !== replacementAssetId ||
        value.replacement.id === value.step.assetId
      )
        throw new Error("This Step replacement review is unavailable.");
      this.publish({ phase: "ready", review: value, error: "" });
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
  private async accept(value: DocumentReplacementStatus, sequence: number) {
    const attempt = this.attempt;
    if (!attempt)
      throw new Error("The replacement outcome could not be confirmed.");
    if (
      value.content.id !== this.contentId ||
      value.content.kind !== "document" ||
      value.draft.kind !== "document"
    )
      throw new Error("The replacement response could not be confirmed.");
    if (
      value.operation &&
      (value.operation.operationId !== attempt.id ||
        value.operation.stepId !== this.stepId ||
        value.operation.sourceAssetId !== attempt.proposal.assetId ||
        value.operation.assetId !== attempt.proposal.replacementAssetId ||
        value.operation.generation !== this.generation)
    )
      throw new Error("The replacement receipt could not be confirmed.");
    if (!value.operation) {
      this.attempt = null;
      this.publish({
        phase: "failed",
        checking: false,
        error:
          "The server confirmed this screenshot was not replaced. Review the current Step before another explicit Replace.",
      });
      return;
    }
    if (!Number.isSafeInteger(value.operation.revision) || value.operation.revision < 1 ||
      !/^[0-9a-f]{64}$/.test(value.operation.stateDigest))
      throw new Error("The replacement receipt could not be confirmed.");
    const history = value.operation.history;
    if (history) {
      const reviewed = this.view.review?.step;
      const proposed = {
        assetId: attempt.proposal.replacementAssetId, annotations: [],
        altText: attempt.proposal.altText, decorative: attempt.proposal.decorative
      };
      const after = canonicalReplacementState(history.after);
      if (!reviewed || canonicalReplacementState(history.before) !== canonicalReplacementState({
        assetId: reviewed.assetId, annotations: reviewed.annotations, altText: reviewed.altText,
        decorative: reviewed.decorative, ...(reviewed.crop ? { crop: reviewed.crop } : {}),
      }) || after !== canonicalReplacementState(proposed) || history.before.assetId === history.after.assetId)
        throw new Error("The replacement history snapshots could not be confirmed.");
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(after));
      const immutableDigest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      if (immutableDigest !== value.operation.stateDigest)
        throw new Error("The immutable replacement result could not be confirmed.");
    }
    const digest =
      value.content.generation === this.generation
        ? await replacementStateDigest(value, this.stepId)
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
      !target.crop &&
      target.altText === attempt.proposal.altText &&
      (target.decorative === true) === attempt.proposal.decorative;
    if (
      value.content.generation === this.generation &&
      (value.content.revision < value.operation.revision ||
        (value.content.revision === value.operation.revision &&
          (!currentMatches || !confirmedReset)))
    )
      throw new Error("The replacement image result could not be confirmed.");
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
  async save(staged: ReplacementCandidate) {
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
      const proposal: DocumentReplacementProposal = {
        ...structuredClone(staged),
        confirmation: true,
        generation: this.generation,
        stepId: this.stepId,
        assetId: reviewed.step.assetId,
        baselineDigest: reviewed.baselineDigest,
        replacementAssetId: reviewed.replacement.id,
      };
      const encoded = new TextEncoder().encode(
        canonicalReplacementProposal({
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
      const value = await this.request<DocumentReplacementOutcome>(
        `/api/contents/${this.contentId}/replacement-operations/${this.attempt.id}`,
        proposal,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (!value.operation)
        throw new Error("The replacement result could not be confirmed.");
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
      const value = await this.request<DocumentReplacementStatus>(
        `/api/contents/${this.contentId}/replacement-operations/${attempt.id}?${query}`,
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
