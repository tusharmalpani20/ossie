import {
  canonicalRedactionProposal,
  canonicalRedactionState,
  canonicalReplacementState,
  type DocumentRedactionReview,
  type DocumentRedactionProposal,
  type DocumentRedactionStatus,
  type DocumentRedactionOutcome,
} from "@ossie/shared";
import { redactionStateDigest } from "./redaction-outcome";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";
export type RedactionCandidate = Pick<
  DocumentRedactionProposal,
  "region" | "altText" | "decorative"
>;
export type RedactionSaveView = {
  phase:
  "loading" | "ready" | "pending" | "unknown" | "failed" | "stale" | "saved";
  review: DocumentRedactionReview | null;
  error: string;
  checking: boolean;
  outcome: DocumentRedactionStatus | null;
  currentMatches: boolean;
};
export class RedactionSaveController {
  view: RedactionSaveView = {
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
    proposal: DocumentRedactionProposal;
    digest: string;
  } | null = null;
  constructor(
    private contentId: string,
    private generation: number,
    private stepId: string,
    private changed: () => void,
    private authority: () => Promise<"allowed" | "stale" | "denied">,
    private accepted: (value: DocumentRedactionStatus) => Promise<void> | void,
    private request: typeof api = api,
    private denied: () => void = () => { },
  ) { }
  get blocked() {
    return this.view.phase === "pending" || this.view.phase === "unknown";
  }
  private publish(values: Partial<RedactionSaveView>) {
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
            ? "The Draft was replaced. Check the exact Save outcome before discarding or reopening the current Draft."
            : "The Draft was replaced. This candidate cannot be applied to it. Discard them and reopen the current Draft.",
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
      const value = await this.request<DocumentRedactionReview>(
        `/api/contents/${this.contentId}/steps/${this.stepId}/redaction-review?generation=${this.generation}`,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (
        value.content.id !== this.contentId ||
        value.content.kind !== "document" ||
        value.content.generation !== this.generation ||
        value.step.id !== this.stepId
      )
        throw new Error("This Step redaction review is unavailable.");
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
  private async accept(value: DocumentRedactionStatus, sequence: number) {
    const attempt = this.attempt;
    if (!attempt)
      throw new Error("The redaction outcome could not be confirmed.");
    if (
      value.content.id !== this.contentId ||
      value.content.kind !== "document" ||
      value.draft.kind !== "document"
    )
      throw new Error("The redaction response could not be confirmed.");
    if (
      value.operation &&
      (value.operation.operationId !== attempt.id ||
        value.operation.stepId !== this.stepId ||
        value.operation.sourceAssetId !== attempt.proposal.assetId ||
        value.operation.assetId === attempt.proposal.assetId ||
        value.operation.generation !== this.generation)
    )
      throw new Error("The redaction receipt could not be confirmed.");
    if (!value.operation) {
      this.attempt = null;
      this.publish({
        phase: "failed",
        checking: false,
        error:
          "The server confirmed this redacted copy was not created. Review the current Step before another explicit Save.",
      });
      return;
    }
    if (
      !Number.isSafeInteger(value.operation.revision) ||
      value.operation.revision < 1 ||
      !/^[0-9a-f]{64}$/.test(value.operation.stateDigest)
    ) throw new Error("The redaction receipt could not be confirmed.");
    const reviewed = this.view.review?.step;
    if (!reviewed) throw new Error("The redaction review is unavailable.");
    // The returned derivative is new, while Crop remains the reviewed source viewport.
    // This static result also binds legacy receipts and earlier recovered generations.
    const after = canonicalRedactionState({
      assetId: value.operation.assetId,
      annotations: [],
      altText: attempt.proposal.altText,
      decorative: attempt.proposal.decorative,
      ...(reviewed.crop ? { crop: reviewed.crop } : {}),
    });
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(after));
    const immutableDigest = [...new Uint8Array(bytes)]
      .map(byte => byte.toString(16).padStart(2, "0")).join("");
    if (immutableDigest !== value.operation.stateDigest)
      throw new Error("The immutable redaction result could not be confirmed.");
    if (value.operation.history) {
      const history = value.operation.history;
      const before = canonicalReplacementState({
        assetId: reviewed.assetId,
        annotations: reviewed.annotations,
        altText: reviewed.altText,
        decorative: reviewed.decorative,
        ...(reviewed.crop ? { crop: reviewed.crop } : {}),
      });
      if (
        canonicalReplacementState(history.before) !== before ||
        canonicalRedactionState(history.after) !== after
      ) throw new Error("The redaction history snapshots could not be confirmed.");
    }
    const digest =
      value.content.generation === this.generation
        ? await redactionStateDigest(value, this.stepId)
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
    if (
      value.content.generation === this.generation &&
      (value.content.revision < value.operation.revision ||
        (value.content.revision === value.operation.revision &&
          !currentMatches))
    )
      throw new Error("The redacted image result could not be confirmed.");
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
  async save(staged: RedactionCandidate) {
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
      const proposal: DocumentRedactionProposal = {
        ...structuredClone(staged),
        confirmation: true,
        generation: this.generation,
        stepId: this.stepId,
        assetId: reviewed.step.assetId,
        baselineDigest: reviewed.baselineDigest,
      };
      const encoded = new TextEncoder().encode(
        canonicalRedactionProposal({ contentId: this.contentId, ...proposal }),
      );
      const bytes = await crypto.subtle.digest("SHA-256", encoded);
      if (!this.active || sequence !== this.sequence) return;
      const digest = [...new Uint8Array(bytes)]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      this.attempt = { id: crypto.randomUUID(), proposal, digest };
      const value = await this.request<DocumentRedactionOutcome>(
        `/api/contents/${this.contentId}/redaction-operations/${this.attempt.id}`,
        proposal,
      );
      if (!this.active || sequence !== this.sequence) return;
      if (!value.operation)
        throw new Error("The redaction result could not be confirmed.");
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
      const value = await this.request<DocumentRedactionStatus>(
        `/api/contents/${this.contentId}/redaction-operations/${attempt.id}?${query}`,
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
