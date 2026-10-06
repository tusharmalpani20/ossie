import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalDemoGuideDestinationProposal,
  validateDemoGuideDestination,
  getDraftGuideDestination,
  decodeDraft,
  type DemoGuideDestination,
  type DemoGuideDestinationProposal,
  type DemoGuideDestinationOperation,
  type DemoGuideDestinationStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoGuideDestinationHistory = Omit<
  DemoGuideDestinationOperation,
  "sourceOperationId"
> & { sourceOperationId: string };
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};
function same(a: DemoGuideDestination, b: DemoGuideDestination) {
  return (
    JSON.stringify(validateDemoGuideDestination(a)) ===
    JSON.stringify(validateDemoGuideDestination(b))
  );
}
/** Guide destination has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoGuideDestinationController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoGuideDestinationProposal;
    resolve: (operation: DemoGuideDestinationOperation) => void;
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
    return `/api/contents/${this.contentId}/demo-guide-destination-operations/${id}`;
  }
  private async accept(
    value: DemoGuideDestinationStatus,
    attempt: NonNullable<DraftDemoGuideDestinationController["attempt"]>,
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
      throw new Error("The Guide destination result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (operation === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this destination change in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current destination before another explicit destination change.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = [
      "operationId",
      "action",
      "guideId",
      "before",
      "after",
      "sourceOperationId",
      "generation",
      "revision",
    ];
    const proposal = attempt.proposal;
    if (
      Object.keys(operation).length !== receiptKeys.length ||
      receiptKeys.some((key) => !Object.hasOwn(operation, key)) ||
      operation.operationId !== attempt.id ||
      operation.generation !== this.generation ||
      operation.action !== proposal.action ||
      operation.guideId !== proposal.guideId ||
      operation.sourceOperationId !== proposal.sourceOperationId ||
      !same(operation.before, proposal.before) ||
      !same(operation.after, proposal.after) ||
      !Number.isSafeInteger(operation.revision) ||
      operation.revision < 1 ||
      (proposal.expectedRevision !== null &&
        operation.revision !== proposal.expectedRevision + 1) ||
      (value.content.generation === this.generation &&
        value.content.revision < operation.revision)
    )
      throw new Error("The Guide destination receipt could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), (char) =>
      char.charCodeAt(0),
    );
    if (
      value.content.generation === this.generation &&
      value.content.revision === operation.revision
    ) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const actual = validateDemoGuideDestination(
          getDraftGuideDestination(scratch, operation.guideId).toJSON(),
        );
        if (!same(actual, proposal.after))
          throw new Error(
            "The saved Guide destination could not be confirmed.",
          );
        // Validate the whole retained state before applying any server bytes.
        const draft = decodeDraft(bytes);
        if (draft.kind !== "demo")
          throw new Error("The saved Draft could not be confirmed.");
      } finally {
        scratch.destroy();
      }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old destination change into the facade: authority is asynchronous,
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
          "This Guide destination was confirmed in an earlier Draft. Reopen the current Draft.",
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
          "This Guide destination was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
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
    attempt: NonNullable<DraftDemoGuideDestinationController["attempt"]>,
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
          : "The Guide destination outcome is unconfirmed. Check its status.",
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
    attempt: NonNullable<DraftDemoGuideDestinationController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoGuideDestinationStatus>(
        this.path(attempt.id),
        attempt.proposal,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, false);
    }
  }
  private async submit(
    build: (
      current: ContentReceipt,
    ) => DemoGuideDestinationProposal | Promise<DemoGuideDestinationProposal>,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Guide destination first.");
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
          "The Draft changed. Reopen its current generation before changing a Guide destination.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = await build(current);
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      canonicalDemoGuideDestinationProposal({
        contentId: this.contentId,
        ...proposal,
      });
      return await new Promise<DemoGuideDestinationOperation>(
        (resolve, reject) => {
          this.attempt = {
            id: crypto.randomUUID(),
            projectId: current.content.projectId,
            proposal: structuredClone(proposal),
            resolve,
            reject,
          };
          void this.send(this.attempt);
        },
      );
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error
            ? reason.message
            : "The Guide destination failed.";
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
  change(
    guideId: string,
    before: DemoGuideDestination,
    after: DemoGuideDestination,
    expectedRevision: number,
  ) {
    const a = validateDemoGuideDestination(structuredClone(before)),
      b = validateDemoGuideDestination(structuredClone(after));
    return this.submit(() => ({
      generation: this.generation,
      action: "change",
      guideId,
      before: a,
      after: b,
      expectedRevision,
      sourceOperationId: null,
      expectedOperationId: null,
    }));
  }
  /** Flush native edits and freeze the current authorized destination for explicit review. */
  async review(guideId: string) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Guide destination first.");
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
          "Reopen the current Draft before reviewing a Guide destination.",
        );
      }
      if (
        !this.allowed() ||
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1
      )
        throw new Error("The current Draft needs fresh confirmation.");
      const guide = current.draft.chapters
        .flatMap((chapter) => chapter.screens)
        .flatMap((screen) => screen.overlays)
        .find((guide) => guide.type === "guide" && guide.id === guideId);
      if (!guide || guide.type !== "guide") throw new Error("The Guide is no longer available.");
      return {
        draft: structuredClone(current.draft),
        guide: structuredClone(guide),
        before: validateDemoGuideDestination(guide.destination),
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
          /* Preserve the read failure. */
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
  inverse(
    entry: DemoGuideDestinationHistory,
    direction: "undo" | "redo",
    latest: string,
  ) {
    const frozen = structuredClone(entry);
    return this.submit(() => ({
      generation: this.generation,
      action: direction,
      guideId: frozen.guideId,
      before: direction === "undo" ? frozen.after : frozen.before,
      after: direction === "undo" ? frozen.before : frozen.after,
      expectedRevision: null,
      sourceOperationId: frozen.sourceOperationId,
      expectedOperationId: latest,
    }));
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DemoGuideDestinationStatus>(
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
