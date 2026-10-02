import {
  canonicalRemovalProposal,
  canonicalReplacementState,
  canonicalRemovalState,
  type DocumentRemovalReview,
  type DocumentRemovalProposal,
  type DocumentRemovalStatus,
  type DocumentRemovalOutcome,
} from "@ossie/shared";
import { removalStateDigest } from "./removal-outcome";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";
export type RemovalSaveView = {
  phase:
  "loading" | "ready" | "pending" | "unknown" | "failed" | "stale" | "saved";
  review: DocumentRemovalReview | null;
  error: string;
  checking: boolean;
  outcome: DocumentRemovalStatus | null;
  currentMatches: boolean;
};
export class RemovalSaveController {
  view: RemovalSaveView = {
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
    proposal: DocumentRemovalProposal;
    digest: string;
  } | null = null;
  constructor(
    private contentId: string,
    private generation: number,
    private stepId: string,
    private changed: () => void,
    private authority: () => Promise<"allowed" | "stale" | "denied">,
    private accepted: (value: DocumentRemovalStatus) => Promise<void> | void,
    private request: typeof api = api,
    private denied: () => void = () => { },
  ) { }
  get blocked() {
    return this.view.phase === "pending" || this.view.phase === "unknown";
  }
  private publish(values: Partial<RemovalSaveView>) {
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
            ? "The Draft was replaced. Check the exact removal outcome before discarding or reopening the current Draft."
            : "The Draft was replaced. This candidate cannot be applied to it. Discard it and reopen the current Draft.",
        });
        return true;
      }
    }
    return false;
  }
  async review() {
    if (!this.active || this.blocked) return;
    const sequence = ++this.sequence;
    this.publish({ phase: "loading", error: "", outcome: null });
    try {
      const value = await this.request<DocumentRemovalReview>(
        `/api/contents/${this.contentId}/steps/${this.stepId}/removal-review?generation=${this.generation}`,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (
        value.content.id !== this.contentId ||
        value.content.kind !== "document" ||
        value.content.generation !== this.generation ||
        value.step.id !== this.stepId
      )
        throw new Error("This Step removal review is unavailable.");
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
  private async accept(value: DocumentRemovalStatus, sequence: number) {
    const attempt = this.attempt;
    if (!attempt)
      throw new Error("The removal outcome could not be confirmed.");
    if (
      value.content.id !== this.contentId ||
      value.content.kind !== "document" ||
      value.draft.kind !== "document"
    )
      throw new Error("The removal response could not be confirmed.");
    if (
      value.operation &&
      (value.operation.operationId !== attempt.id ||
        value.operation.stepId !== this.stepId ||
        value.operation.sourceAssetId !== attempt.proposal.assetId ||
        value.operation.generation !== this.generation)
    )
      throw new Error("The removal receipt could not be confirmed.");
    if (!value.operation) {
      this.attempt = null;
      this.publish({
        phase: "failed",
        checking: false,
        error:
          "The server confirmed this operation did not remove the screenshot. Review the current Step before another explicit Remove.",
      });
      return;
    }
    if (!Number.isSafeInteger(value.operation.revision) || value.operation.revision < 1 ||
      !/^[0-9a-f]{64}$/.test(value.operation.stateDigest))
      throw new Error("The removal receipt could not be confirmed.");
    const history = value.operation.history;
    if (history) {
      const reviewed = this.view.review?.step;
      const before = canonicalReplacementState(history.before);
      const after = canonicalRemovalState(history.after);
      if (!reviewed || before !== canonicalReplacementState({
        assetId: reviewed.assetId, annotations: reviewed.annotations, altText: reviewed.altText,
        decorative: reviewed.decorative, ...(reviewed.crop ? { crop: reviewed.crop } : {}),
      }) || after !== canonicalRemovalState({
        assetId: null, annotations: [], altText: reviewed.altText, decorative: false,
      })) throw new Error("The removal history snapshots could not be confirmed.");
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(after));
      const immutableDigest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      if (immutableDigest !== value.operation.stateDigest)
        throw new Error("The immutable removal result could not be confirmed.");
    }
    const digest =
      value.content.generation === this.generation
        ? await removalStateDigest(value, this.stepId)
        : null;
    if (!this.active || sequence !== this.sequence) return;
    const target = value.draft.sections
      ?.flatMap((section) => section.blocks)
      .find((block) => block.id === this.stepId);
    const currentMatches =
      value.content.generation === this.generation &&
      target?.type === "step" &&
      target.assetId === null &&
      digest === value.operation.stateDigest;
    const confirmedReset =
      target?.type === "step" &&
      target.annotations.length === 0 &&
      !target.crop &&
      target.altText === this.view.review?.step.altText &&
      !target.decorative;
    if (
      value.content.generation === this.generation &&
      (value.content.revision < value.operation.revision ||
        (value.content.revision === value.operation.revision &&
          (!currentMatches || !confirmedReset)))
    )
      throw new Error("The screenshot removal result could not be confirmed.");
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
  async save() {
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
      const proposal: DocumentRemovalProposal = {
        confirmation: true,
        generation: this.generation,
        stepId: this.stepId,
        assetId: reviewed.step.assetId,
        baselineDigest: reviewed.baselineDigest,
      };
      const encoded = new TextEncoder().encode(
        canonicalRemovalProposal({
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
      const value = await this.request<DocumentRemovalOutcome>(
        `/api/contents/${this.contentId}/removal-operations/${this.attempt.id}`,
        proposal,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (!value.operation)
        throw new Error("The removal result could not be confirmed.");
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
      const value = await this.request<DocumentRemovalStatus>(
        `/api/contents/${this.contentId}/removal-operations/${attempt.id}?${query}`,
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
