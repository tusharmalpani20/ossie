import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalDemoChapterMoveProposal,
  validateDemoChapterPlacement,
  demoChapterRecords,
  demoChapterPlacement,
  previewDemoChapterMove,
  decodeDraft,
  type DemoChapter,
  type DemoChapterPlacement,
  type DemoChapterMoveProposal,
  type DemoChapterMoveOperation,
  type DemoChapterMoveStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoChapterMoveHistory = Omit<
  DemoChapterMoveOperation,
  "sourceOperationId"
> & { sourceOperationId: string };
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

/** Chapter move has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoChapterMoveController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoChapterMoveProposal;
    resolve: (operation: DemoChapterMoveOperation) => void;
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
    return `/api/contents/${this.contentId}/demo-chapter-move-operations/${id}`;
  }
  private async accept(
    value: DemoChapterMoveStatus,
    attempt: NonNullable<DraftDemoChapterMoveController["attempt"]>,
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
      throw new Error("The Chapter move result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (operation === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this move in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current position before another explicit Chapter move.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const receiptKeys = [
      "operationId",
      "action",
      "chapterId",
      "from",
      "to",
      "chapterDigest",
      "sourceOperationId",
      "generation",
      "revision",
    ];
    const placementKeys = ["previousChapterId", "nextChapterId"];
    if (
      Object.keys(operation).length !== receiptKeys.length ||
      receiptKeys.some((key) => !Object.hasOwn(operation, key)) ||
      !operation.from ||
      !operation.to ||
      [operation.from, operation.to].some(
        (p) =>
          Object.keys(p).length !== placementKeys.length ||
          placementKeys.some((key) => !Object.hasOwn(p, key)),
      )
    )
      throw new Error("The Chapter move receipt shape could not be confirmed.");
    const proposal = attempt.proposal;
    if (
      operation.operationId !== attempt.id ||
      operation.generation !== this.generation ||
      operation.action !== proposal.action ||
      operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.chapterId !== null &&
        operation.chapterId !== proposal.chapterId) ||
      !samePlacement(operation.from, proposal.from) ||
      !samePlacement(operation.to, proposal.to) ||
      !Number.isSafeInteger(operation.revision) ||
      operation.revision < 1 ||
      (proposal.expectedRevision !== null &&
        operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.chapterDigest)
    )
      throw new Error("The Chapter move receipt could not be confirmed.");
    const expectedDigest = proposal.chapterDigest;
    if (!this.active || this.attempt !== attempt) return;
    if (
      operation.chapterDigest !== expectedDigest ||
      (value.content.generation === this.generation &&
        value.content.revision < operation.revision)
    )
      throw new Error("The immutable Chapter could not be confirmed.");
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
        if (!record || record.deleted)
          throw new Error("The saved Chapter lifecycle could not be confirmed.");
        if (!record.deleted) {
          const actualDraft = decodeDraft(bytes);
          if (
            actualDraft.kind !== "demo" ||
            !samePlacement(
              demoChapterPlacement(actualDraft, operation.chapterId),
              proposal.action === "undo" ? operation.from : operation.to,
            )
          )
            throw new Error(
              "The saved Chapter position could not be confirmed.",
            );
        }
        // An inverse reorders the current Chapter without overwriting peer title
        // or child changes; only an original move binds that full reviewed payload.
        if (
          proposal.action === "move" &&
          (await digest(JSON.stringify(record.chapter))) !== expectedDigest
        )
          throw new Error("The saved full Chapter could not be confirmed.");
      } finally {
        scratch.destroy();
      }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old move into the facade: authority is asynchronous,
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
          "This Chapter move was confirmed in an earlier Draft. Reopen the current Draft.",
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
          "This Chapter move was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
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
    attempt: NonNullable<DraftDemoChapterMoveController["attempt"]>,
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
          : "The Chapter move outcome is unconfirmed. Check its status.",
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
    attempt: NonNullable<DraftDemoChapterMoveController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoChapterMoveStatus>(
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
    ) => DemoChapterMoveProposal | Promise<DemoChapterMoveProposal>,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Chapter move first.");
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
          "The Draft changed. Reopen its current generation before moving a Chapter.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = await build(current);
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      canonicalDemoChapterMoveProposal({
        contentId: this.contentId,
        ...proposal,
      });
      return await new Promise<DemoChapterMoveOperation>((resolve, reject) => {
        this.attempt = {
          id: crypto.randomUUID(),
          projectId: current.content.projectId,
          proposal: structuredClone(proposal),
          resolve,
          reject,
        };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error ? reason.message : "The Chapter move failed.";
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
  move(
    chapter: DemoChapter,
    from: DemoChapterPlacement,
    to: DemoChapterPlacement,
    expectedRevision: number,
  ) {
    const frozen = structuredClone(chapter),
      a = validateDemoChapterPlacement(structuredClone(from)),
      b = validateDemoChapterPlacement(structuredClone(to));
    const full = JSON.stringify(frozen);
    return this.submit(async () => ({
      generation: this.generation,
      action: "move",
      chapterId: frozen.id,
      from: a,
      to: b,
      chapterDigest: await digest(full),
      expectedRevision,
      sourceOperationId: null,
      expectedOperationId: null,
    }));
  }
  /** Fresh review validates both the current source and the target-excluded destination. */
  async review(chapterId: string, to: DemoChapterPlacement) {
    const frozen = validateDemoChapterPlacement(structuredClone(to));
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Chapter move first.");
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
          "Reopen the current Draft before reviewing a Chapter move.",
        );
      }
      if (
        !this.allowed() ||
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1
      )
        throw new Error("The current Draft needs fresh confirmation.");
      const from = demoChapterPlacement(current.draft, chapterId);
      if (!samePlacement(from, frozen))
        previewDemoChapterMove(current.draft, { chapterId, from, to: frozen });
      const chapter = current.draft.chapters.find((chapter) => chapter.id === chapterId)!;
      return {
        draft: structuredClone(current.draft),
        chapter: structuredClone(chapter),
        from,
        to: frozen,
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
          /* Preserve original read failure. */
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
    entry: DemoChapterMoveHistory,
    direction: "undo" | "redo",
    latest: string,
  ) {
    const frozen = structuredClone(entry);
    return this.submit(() => ({
      generation: this.generation,
      action: direction,
      chapterId: frozen.chapterId,
      from: frozen.from,
      to: frozen.to,
      chapterDigest: frozen.chapterDigest,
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
      const value = await this.request<DemoChapterMoveStatus>(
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
