import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalDemoCtaProposal,
  initialDemoCta,
  type DemoCta,
  validateDemoCtaPlacement,
  type DemoCtaInput,
  type DemoCtaPlacement,
  type DemoCtaProposal,
  type DemoCtaOperation,
  type DemoCtaStatus,
} from "@ossie/shared";
import {
  demoCtaPlacement,
  demoCtaDigest,
  validateDemoCtaResult,
} from "./draft-demo-cta-result";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoCtaHistory = Omit<DemoCtaOperation, "sourceOperationId"> & {
  sourceOperationId: string;
};
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};
/** CTA change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoCtaController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoCtaProposal;
    expectedDigest: string | null;
    resolve: (operation: DemoCtaOperation) => void;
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
    private readonly denied: () => void = () => {},
    private readonly roomCurrent: () => boolean = allowed,
    private readonly olderGeneration: () => void = () => {},
  ) {}
  private publish() {
    if (this.active) this.changed();
  }
  private path(id: string) {
    return `/api/contents/${this.contentId}/demo-cta-operations/${id}`;
  }
  private async accept(
    value: DemoCtaStatus,
    attempt: NonNullable<DraftDemoCtaController["attempt"]>,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    // Retain one response snapshot across asynchronous digest verification.
    value = structuredClone(value);
    if (
      value.content.id !== this.contentId ||
      value.content.projectId !== attempt.projectId ||
      value.content.kind !== "demo" ||
      !Number.isSafeInteger(value.content.revision) ||
      !Number.isSafeInteger(value.content.generation) ||
      value.content.generation < 1 ||
      value.content.revision < 1
    )
      throw new Error("The CTA change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const candidate = value.operation;
    if (candidate === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this CTA change in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current position before another explicit CTA change.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const { operation, bytes } = await validateDemoCtaResult(
      value,
      attempt,
      this.generation,
    );
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old change into the facade: authority is asynchronous,
      // so the old room may still look live while that read is in flight.
      this.olderGeneration();
      try {
        await this.authority();
      } catch {
        /* The immutable receipt still confirms the earlier outcome. */
      }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = {
        ...initial,
        error:
          "This CTA change was confirmed in an earlier Draft. Reopen the current Draft.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (!this.roomCurrent()) {
      this.attempt = null;
      this.view = {
        ...initial,
        error:
          "This CTA change was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    Y.applyUpdate(this.doc, bytes, this.provider);
    this.attempt = null;
    this.view = { ...initial };
    attempt.resolve(operation);
    this.publish();
  }
  private async failure(
    reason: unknown,
    attempt: NonNullable<DraftDemoCtaController["attempt"]>,
    checking: boolean,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.attempt = null;
      this.view = { ...initial };
      attempt.reject(reason);
      this.denied();
      return;
    }
    const uncertain =
      checking ||
      !(reason instanceof ApiError) ||
      !reason.status ||
      reason.status >= 500;
    if (!uncertain) {
      this.attempt = null;
      attempt.reject(reason);
    }
    this.view = {
      pending: false,
      unknown: uncertain,
      conflict:
        !uncertain && reason instanceof ApiError && reason.status === 409,
      error:
        reason instanceof Error
          ? reason.message
          : "The CTA change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (
      reason instanceof ApiError &&
      [403, 404, 409, 410].includes(reason.status)
    ) {
      try {
        await this.authority();
      } catch {
        /* Preserve the proposal and the original failure. */
      }
    }
  }
  private async send(
    attempt: NonNullable<DraftDemoCtaController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoCtaStatus>(
        this.path(attempt.id),
        attempt.proposal,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, false);
    }
  }
  private async submit(
    build: (current: ContentReceipt) => DemoCtaProposal,
    expectedDigest: string | null,
    reviewedCTAJson?: string,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current CTA change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(
        `/api/contents/${this.contentId}`,
      );
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1 ||
        !Number.isSafeInteger(current.content.generation) ||
        current.content.generation < 1
      )
        throw new Error("The current Draft revision could not be confirmed.");
      if (
        current.content.id !== this.contentId ||
        current.content.kind !== "demo" ||
        current.content.generation !== this.generation
      ) {
        if (current.content.generation !== this.generation)
          this.olderGeneration();
        await this.authority();
        throw new Error(
          "The Draft changed. Reopen its current generation before changing a CTA.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      const digest =
        reviewedCTAJson === undefined
          ? expectedDigest
          : await demoCtaDigest(reviewedCTAJson);
      canonicalDemoCtaProposal({ contentId: this.contentId, ...proposal });
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      return await new Promise<DemoCtaOperation>((resolve, reject) => {
        this.attempt = {
          id: crypto.randomUUID(),
          projectId: current.content.projectId,
          proposal: structuredClone(proposal),
          expectedDigest: digest,
          resolve,
          reject,
        };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error ? reason.message : "The CTA change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (
        reason instanceof ApiError &&
        [403, 404, 409, 410].includes(reason.status)
      ) {
        try {
          await this.authority();
        } catch {
          /* Keep the original failure. */
        }
      }
      throw reason;
    }
  }
  create(
    input: DemoCtaInput,
    placement: DemoCtaPlacement,
    expectedRevision: number,
  ) {
    const normalized = initialDemoCta(this.contentId, structuredClone(input));
    const frozenInput = {
      title: normalized.title,
      accessibleText: normalized.accessibleText,
      rect: structuredClone(normalized.rect),
      style: normalized.style,
      destination: structuredClone(normalized.destination),
    };
    const frozenPlacement = validateDemoCtaPlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "create",
        ctaId: null,
        cta: frozenInput,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
    );
  }
  delete(
    ctaId: string,
    placement: DemoCtaPlacement,
    expectedRevision: number,
    reviewedCTA: DemoCta,
  ) {
    // Copy the exact native rect/style/labels before flushing or hashing, without normalization.
    const snapshot = structuredClone(reviewedCTA);
    if (snapshot.id !== ctaId)
      throw new Error("Review the exact CTA before deleting it.");
    const frozenPlacement = validateDemoCtaPlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "delete",
        ctaId,
        cta: null,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
      JSON.stringify(snapshot),
    );
  }
  /** Review the full visible CTA only after native changes have persisted. */
  async reviewDeletion(ctaId: string) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current CTA change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(
        `/api/contents/${this.contentId}`,
      );
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (
        current.content.id !== this.contentId ||
        current.content.kind !== "demo" ||
        current.draft.kind !== "demo" ||
        current.content.generation !== this.generation
      ) {
        if (current.content.generation !== this.generation)
          this.olderGeneration();
        await this.authority();
        throw new Error(
          "Reopen the current Draft before reviewing CTA deletion.",
        );
      }
      if (
        !this.allowed() ||
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1
      )
        throw new Error("The current Draft needs fresh confirmation.");
      const cta = current.draft.chapters
        .flatMap((chapter) =>
          chapter.screens.flatMap((screen) => screen.overlays),
        )
        .find((cta): cta is DemoCta => cta.type === "cta" && cta.id === ctaId);
      if (!cta)
        throw new Error("The CTA is unavailable. Review the current Draft.");
      return {
        draft: structuredClone(current.draft),
        cta: structuredClone(cta),
        placement: demoCtaPlacement(current.draft, ctaId),
        revision: current.content.revision,
      };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (
        reason instanceof ApiError &&
        [403, 404, 410].includes(reason.status)
      ) {
        try {
          await this.authority();
        } catch {
          /* Keep the original read failure. */
        }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  /** Review only an explicit adjacent gap after native persistence. */
  async review(placement: DemoCtaPlacement) {
    const frozenPlacement = validateDemoCtaPlacement(
      structuredClone(placement),
    );
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current CTA change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(
        `/api/contents/${this.contentId}`,
      );
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1 ||
        !Number.isSafeInteger(current.content.generation) ||
        current.content.generation < 1
      )
        throw new Error("The current Draft revision could not be confirmed.");
      if (
        current.content.id !== this.contentId ||
        current.content.kind !== "demo" ||
        current.draft.kind !== "demo" ||
        current.content.generation !== this.generation
      ) {
        if (current.content.generation !== this.generation)
          this.olderGeneration();
        await this.authority();
        throw new Error(
          "Reopen the current Draft before reviewing CTA insertion.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const screen = current.draft.chapters
        .flatMap((chapter) => chapter.screens)
        .find((screen) => screen.id === frozenPlacement.screenId);
      const ids = screen?.overlays.map((cta) => cta.id);
      const index =
        frozenPlacement.nextOverlayId === null
          ? ids?.length
          : ids?.indexOf(frozenPlacement.nextOverlayId);
      if (
        !ids ||
        index === undefined ||
        index < 0 ||
        (ids[index - 1] ?? null) !== frozenPlacement.previousOverlayId ||
        (ids[index] ?? null) !== frozenPlacement.nextOverlayId
      )
        throw new Error(
          "The CTA position changed. Choose its current adjacent position.",
        );
      return {
        draft: structuredClone(current.draft),
        screen: structuredClone(screen!),
        revision: current.content.revision,
        placement: frozenPlacement,
      };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (
        reason instanceof ApiError &&
        [403, 404, 410].includes(reason.status)
      ) {
        try {
          await this.authority();
        } catch {
          /* Keep the original read failure. */
        }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  inverse(entry: DemoCtaHistory, direction: "undo" | "redo", latest: string) {
    const frozen = structuredClone(entry);
    return this.submit(
      () => ({
        generation: this.generation,
        action:
          (direction === "undo") === (frozen.action === "delete")
            ? "restore"
            : "remove",
        ctaId: frozen.ctaId,
        cta: null,
        placement: frozen.placement,
        expectedRevision: null,
        sourceOperationId: frozen.sourceOperationId,
        expectedOperationId: latest,
      }),
      frozen.ctaDigest,
    );
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DemoCtaStatus>(
        `${this.path(attempt.id)}?generation=${this.generation}`,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, true);
    } finally {
      if (this.active && this.attempt === attempt) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  dismissError() {
    if (!this.attempt && !this.view.pending) {
      this.view = { ...initial };
      this.publish();
    }
  }
  destroy() {
    this.active = false;
    this.sequence++;
    this.attempt?.reject(new Error("The Draft room closed."));
    this.attempt = null;
    this.view = { ...initial };
  }
}
