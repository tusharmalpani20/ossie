import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalDemoGuideProposal,
  initialDemoGuide,
  demoGuidePlacement,
  type DemoGuide,
  validateDemoGuidePlacement,
  type DemoGuideInput,
  type DemoGuidePlacement,
  type DemoGuideProposal,
  type DemoGuideOperation,
  type DemoGuideStatus,
} from "@ossie/shared";
import {
  demoGuideDigest,
  validateDemoGuideResult,
} from "./draft-demo-guide-result";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoGuideHistory = Omit<DemoGuideOperation, "sourceOperationId"> & {
  sourceOperationId: string;
};
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};
/** Guide change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoGuideController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoGuideProposal;
    expectedDigest: string | null;
    resolve: (operation: DemoGuideOperation) => void;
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
    return `/api/contents/${this.contentId}/demo-guide-operations/${id}`;
  }
  private async accept(
    value: DemoGuideStatus,
    attempt: NonNullable<DraftDemoGuideController["attempt"]>,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    if (
      value.content.id !== this.contentId ||
      value.content.projectId !== attempt.projectId ||
      value.content.kind !== "demo" ||
      !Number.isSafeInteger(value.content.revision) ||
      !Number.isSafeInteger(value.content.generation) ||
      value.content.generation < 1 ||
      value.content.revision < 1
    )
      throw new Error("The Guide change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const candidate = value.operation;
    if (candidate === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this Guide change in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current position before another explicit Guide change.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const { operation, bytes } = await validateDemoGuideResult(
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
          "This Guide change was confirmed in an earlier Draft. Reopen the current Draft.",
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
          "This Guide change was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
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
    attempt: NonNullable<DraftDemoGuideController["attempt"]>,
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
          : "The Guide change outcome is unconfirmed. Check its status.",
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
    attempt: NonNullable<DraftDemoGuideController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoGuideStatus>(
        this.path(attempt.id),
        attempt.proposal,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, false);
    }
  }
  private async submit(
    build: (current: ContentReceipt) => DemoGuideProposal,
    expectedDigest: string | null,
    reviewedGuideJson?: string,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Guide change first.");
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
          "The Draft changed. Reopen its current generation before changing a Guide.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      const digest =
        reviewedGuideJson === undefined
          ? expectedDigest
          : await demoGuideDigest(reviewedGuideJson);
      canonicalDemoGuideProposal({ contentId: this.contentId, ...proposal });
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      return await new Promise<DemoGuideOperation>((resolve, reject) => {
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
          reason instanceof Error ? reason.message : "The Guide change failed.";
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
    input: DemoGuideInput,
    placement: DemoGuidePlacement,
    expectedRevision: number,
  ) {
    const normalized = initialDemoGuide(this.contentId, structuredClone(input));
    const frozenInput = {
      title: normalized.title,
      accessibleText: normalized.accessibleText,
      point: structuredClone(normalized.point),
      destination: structuredClone(normalized.destination),
    };
    const frozenPlacement = validateDemoGuidePlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "create",
        guideId: null,
        guide: frozenInput,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
    );
  }
  delete(
    guideId: string,
    placement: DemoGuidePlacement,
    expectedRevision: number,
    reviewedGuide: DemoGuide,
  ) {
    // Copy the exact native body/labels before flushing or hashing, without normalization.
    const snapshot = structuredClone(reviewedGuide);
    if (snapshot.id !== guideId)
      throw new Error("Review the exact Guide before deleting it.");
    const frozenPlacement = validateDemoGuidePlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "delete",
        guideId,
        guide: null,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
      JSON.stringify(snapshot),
    );
  }
  /** Review the full visible Guide only after native changes have persisted. */
  async reviewDeletion(guideId: string) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Guide change first.");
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
          "Reopen the current Draft before reviewing Guide deletion.",
        );
      }
      if (
        !this.allowed() ||
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1
      )
        throw new Error("The current Draft needs fresh confirmation.");
      const guide = current.draft.chapters
        .flatMap((chapter) =>
          chapter.screens.flatMap((screen) => screen.overlays),
        )
        .find((guide): guide is DemoGuide => guide.type === "guide" && guide.id === guideId);
      if (!guide)
        throw new Error("The Guide is unavailable. Review the current Draft.");
      return {
        draft: structuredClone(current.draft),
        guide: structuredClone(guide),
        placement: demoGuidePlacement(current.draft, guideId),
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
  async review(placement: DemoGuidePlacement) {
    const frozenPlacement = validateDemoGuidePlacement(
      structuredClone(placement),
    );
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Guide change first.");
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
          "Reopen the current Draft before reviewing Guide insertion.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const screen = current.draft.chapters
        .flatMap((chapter) => chapter.screens)
        .find((screen) => screen.id === frozenPlacement.screenId);
      const ids = screen?.overlays.map((guide) => guide.id);
      const index =
        frozenPlacement.nextGuideId === null
          ? ids?.length
          : ids?.indexOf(frozenPlacement.nextGuideId);
      if (
        !ids ||
        index === undefined ||
        index < 0 ||
        (ids[index - 1] ?? null) !== frozenPlacement.previousGuideId ||
        (ids[index] ?? null) !== frozenPlacement.nextGuideId
      )
        throw new Error(
          "The Guide position changed. Choose its current adjacent position.",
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
  inverse(entry: DemoGuideHistory, direction: "undo" | "redo", latest: string) {
    const frozen = structuredClone(entry);
    return this.submit(
      () => ({
        generation: this.generation,
        action:
          (direction === "undo") === (frozen.action === "delete")
            ? "restore"
            : "remove",
        guideId: frozen.guideId,
        guide: null,
        placement: frozen.placement,
        expectedRevision: null,
        sourceOperationId: frozen.sourceOperationId,
        expectedOperationId: latest,
      }),
      frozen.guideDigest,
    );
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DemoGuideStatus>(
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
