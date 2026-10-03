import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalInitialDemoChapter,
  canonicalDemoChapterProposal,
  initialDemoChapter,
  validateDemoChapterPlacement,
  demoChapterRecords,
  demoChapterPlacement,
  decodeDraft,
  type DemoChapter,
  type DemoChapterInput,
  type DemoChapterPlacement,
  type DemoChapterProposal,
  type DemoChapterOperation,
  type DemoChapterStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoChapterHistory = Omit<
  DemoChapterOperation,
  "sourceOperationId"
> & {
  sourceOperationId: string;
};
import type { StructureView } from "./draft-structure-controller";
const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};
async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
function samePlacement(a: DemoChapterPlacement, b: DemoChapterPlacement) {
  return (
    a.previousChapterId === b.previousChapterId &&
    a.nextChapterId === b.nextChapterId
  );
}
/** Chapter change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoChapterController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoChapterProposal;
    expectedDigest: string | null;
    resolve: (operation: DemoChapterOperation) => void;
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
    return `/api/contents/${this.contentId}/demo-chapter-operations/${id}`;
  }
  private async accept(
    value: DemoChapterStatus,
    attempt: NonNullable<DraftDemoChapterController["attempt"]>,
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
      throw new Error("The Chapter change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (operation === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this Chapter change in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current position before another explicit Chapter change.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = [
      "operationId",
      "action",
      "chapterId",
      "placement",
      "chapterDigest",
      "sourceOperationId",
      "generation",
      "revision",
    ];
    const placementKeys = ["previousChapterId", "nextChapterId"];
    if (
      Object.keys(operation).length !== receiptKeys.length ||
      receiptKeys.some((key) => !Object.hasOwn(operation, key)) ||
      !operation.placement ||
      Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some((key) => !Object.hasOwn(operation.placement, key))
    )
      throw new Error(
        "The Chapter change receipt shape could not be confirmed.",
      );
    const proposal = attempt.proposal;
    if (
      operation.operationId !== attempt.id ||
      operation.generation !== this.generation ||
      operation.action !== proposal.action ||
      operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.chapterId !== null &&
        operation.chapterId !== proposal.chapterId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) ||
      operation.revision < 1 ||
      (proposal.expectedRevision !== null &&
        operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.chapterDigest)
    )
      throw new Error("The Chapter change receipt could not be confirmed.");
    const expectedDigest =
      attempt.expectedDigest ??
      (await digest(
        canonicalInitialDemoChapter(operation.chapterId, proposal.chapter!),
      ));
    if (!this.active || this.attempt !== attempt) return;
    if (
      operation.chapterDigest !== expectedDigest ||
      (value.content.generation === this.generation &&
        value.content.revision < operation.revision)
    )
      throw new Error("The immutable reviewed Chapter could not be confirmed.");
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
        const record = demoChapterRecords(scratch).find(
          (record) => record.id === operation.chapterId,
        );
        if (
          !record ||
          !record.managed ||
          record.deleted !==
            (proposal.action === "remove" || proposal.action === "delete")
        )
          throw new Error(
            "The saved Chapter lifecycle could not be confirmed.",
          );
        if (!record.deleted) {
          const actualDraft = decodeDraft(bytes);
          if (
            actualDraft.kind !== "demo" ||
            !samePlacement(
              demoChapterPlacement(actualDraft, operation.chapterId),
              operation.placement,
            )
          )
            throw new Error(
              "The saved Chapter position could not be confirmed.",
            );
        }
        // Each lifecycle result retains the complete immutable unit, including hidden Screens/Guides.
        if (
          (await digest(JSON.stringify(record.chapter))) !== expectedDigest ||
          (proposal.action === "create" &&
            JSON.stringify(record.chapter) !==
              JSON.stringify(
                initialDemoChapter(operation.chapterId, proposal.chapter!),
              ))
        )
          throw new Error("The saved reviewed Chapter could not be confirmed.");
      } finally {
        scratch.destroy();
      }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old creation into the facade: authority is asynchronous,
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
          "This Chapter change was confirmed in an earlier Draft. Reopen the current Draft.",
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
          "This Chapter change was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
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
    attempt: NonNullable<DraftDemoChapterController["attempt"]>,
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
          : "The Chapter change outcome is unconfirmed. Check its status.",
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
    attempt: NonNullable<DraftDemoChapterController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoChapterStatus>(
        this.path(attempt.id),
        attempt.proposal,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, false);
    }
  }
  private async submit(
    build: (current: ContentReceipt) => DemoChapterProposal,
    expectedDigest: string | null,
    reviewedSnapshot: string | null = null,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Chapter change first.");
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
          "The Draft changed. Reopen its current generation before changing a Chapter.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDemoChapterProposal({ contentId: this.contentId, ...proposal });
      const immutableDigest =
        reviewedSnapshot === null
          ? expectedDigest
          : await digest(reviewedSnapshot);
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      return await new Promise<DemoChapterOperation>((resolve, reject) => {
        this.attempt = {
          id: crypto.randomUUID(),
          projectId: current.content.projectId,
          proposal: structuredClone(proposal),
          expectedDigest: immutableDigest,
          resolve,
          reject,
        };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error
            ? reason.message
            : "The Chapter change failed.";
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
    input: DemoChapterInput,
    placement: DemoChapterPlacement,
    expectedRevision: number,
  ) {
    const normalized = initialDemoChapter(
      this.contentId,
      structuredClone(input),
    );
    const frozenInput = { title: normalized.title };
    const frozenPlacement = validateDemoChapterPlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "create",
        chapterId: null,
        chapter: frozenInput,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
    );
  }
  delete(
    chapterId: string,
    placement: DemoChapterPlacement,
    expectedRevision: number,
    reviewedChapter: DemoChapter,
  ) {
    // Preserve exact native whitespace and the ordered Screen/Guide unit before flushing.
    const snapshot = structuredClone(reviewedChapter);
    if (snapshot.id !== chapterId)
      throw new Error("Review the exact Chapter before deleting it.");
    const frozenPlacement = validateDemoChapterPlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "delete",
        chapterId,
        chapter: null,
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
      JSON.stringify(snapshot),
    );
  }
  /** Review a visible complete Chapter only after native edits have persisted. */
  async reviewDeletion(chapterId: string) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Chapter change first.");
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
          "Reopen the current Draft before reviewing Chapter deletion.",
        );
      }
      if (
        !this.allowed() ||
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1
      )
        throw new Error("The current Draft needs fresh confirmation.");
      const chapter = current.draft.chapters.find(
        (chapter) => chapter.id === chapterId,
      );
      if (!chapter)
        throw new Error(
          "The Chapter is unavailable. Review the current Draft.",
        );
      return {
        draft: structuredClone(current.draft),
        chapter: structuredClone(chapter),
        placement: demoChapterPlacement(current.draft, chapterId),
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
          /* Preserve the original read failure. */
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
  async review(placement: DemoChapterPlacement) {
    const frozenPlacement = validateDemoChapterPlacement(
      structuredClone(placement),
    );
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Chapter change first.");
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
          "Reopen the current Draft before reviewing Chapter insertion.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const ids = current.draft.chapters.map((chapter) => chapter.id);
      const index =
        frozenPlacement.nextChapterId === null
          ? ids.length
          : ids.indexOf(frozenPlacement.nextChapterId);
      if (
        index < 0 ||
        (ids[index - 1] ?? null) !== frozenPlacement.previousChapterId ||
        (ids[index] ?? null) !== frozenPlacement.nextChapterId
      )
        throw new Error(
          "The Chapter position changed. Choose its current adjacent position.",
        );
      return {
        draft: structuredClone(current.draft),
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
  inverse(
    entry: DemoChapterHistory,
    direction: "undo" | "redo",
    latest: string,
  ) {
    const frozen = structuredClone(entry);
    return this.submit(
      () => ({
        generation: this.generation,
        action:
          (direction === "undo") !== (frozen.action === "delete")
            ? "remove"
            : "restore",
        chapterId: frozen.chapterId,
        chapter: null,
        placement: frozen.placement,
        expectedRevision: null,
        sourceOperationId: frozen.sourceOperationId,
        expectedOperationId: latest,
      }),
      frozen.chapterDigest,
    );
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DemoChapterStatus>(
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
