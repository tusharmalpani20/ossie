import {
  canonicalDocumentPublicationProposal,
  documentPublicationReadiness,
  validateDocumentPublicationOperation,
  validateDraftCover,
  validateDocumentIcon,
  type DocumentPublicationOperation,
  type DocumentPublicationProposal,
  type DocumentPublicationReview,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";

export type DocumentPublicationContext = {
  /** Null while the editor has unsaved work or cannot identify its saved source. */
  source(): DocumentPublicationProposal | null;
  online(): boolean;
  canPublish(): boolean;
  canRead(): boolean;
};
export type DocumentPublicationView = {
  phase:
    | "idle"
    | "reviewing"
    | "review"
    | "pending"
    | "unknown"
    | "confirmed"
    | "failed";
  review: DocumentPublicationReview | null;
  operation: DocumentPublicationOperation | null;
  stale: boolean;
  publishDenied: boolean;
  accessDenied: boolean;
  error: string;
};
type Attempt = { operationId: string; review: DocumentPublicationReview };
const initial = (): DocumentPublicationView => ({
  phase: "idle",
  review: null,
  operation: null,
  stale: false,
  publishDenied: false,
  accessDenied: false,
  error: "",
});
function exact(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).length !== keys.length ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new Error("The publication response could not be confirmed.");
  return value as Record<string, unknown>;
}
function sameSource(
  a: DocumentPublicationProposal | null,
  b: DocumentPublicationProposal,
): boolean {
  return (
    !!a &&
    a.generation === b.generation &&
    a.revision === b.revision &&
    a.draftDigest === b.draftDigest
  );
}
async function digest(value: unknown): Promise<string> {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(value)),
      ),
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Publication has its own outcome lifecycle and never applies an editor update or Undo entry. */
export class DocumentPublicationController {
  view: DocumentPublicationView = initial();
  private reviewed: DocumentPublicationReview | null = null;
  private attempt: Attempt | null = null;
  private disposed = false;
  private serial = 0;
  private reviewInvalidated = false;
  private cancelRequest: (() => void) | null = null;

  constructor(
    private contentId: string,
    private projectId: string,
    private context: DocumentPublicationContext,
    private changed: () => void,
    private request: typeof api = api,
  ) {}

  private publishView(patch: Partial<DocumentPublicationView>) {
    if (this.disposed) return;
    this.view = { ...this.view, ...patch };
    this.changed();
  }
  private readAllowed(): boolean {
    if (this.disposed) return false;
    if (this.context.canRead()) return true;
    this.clearAccess("This Document is unavailable.");
    return false;
  }
  private clearAccess(error: string) {
    this.serial++;
    this.cancelRequest?.();
    this.reviewed = null;
    this.attempt = null;
    this.publishView({
      ...initial(),
      phase: "failed",
      accessDenied: true,
      error,
    });
  }
  private fail(error: unknown, publishing: boolean) {
    if (error instanceof ApiError && [401, 404].includes(error.status)) {
      this.clearAccess(contentError(error));
      return;
    }
    this.publishView({
      phase: "failed",
      error: contentError(error),
      stale: true,
      publishDenied:
        publishing && error instanceof ApiError && error.status === 403,
    });
  }

  private async receive(path: string, body?: unknown): Promise<unknown> {
    let cancel!: () => void;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(new Error("The publication request was closed."));
    });
    this.cancelRequest = cancel;
    try {
      return await Promise.race([this.request<unknown>(path, body), cancelled]);
    } finally {
      if (this.cancelRequest === cancel) this.cancelRequest = null;
    }
  }

  /** Editor subscriptions call this on saved-source, connectivity or authority changes. */
  sourceChanged() {
    if (!this.readAllowed()) return;
    const stale =
      !this.context.online() ||
      (this.reviewed !== null &&
        !sameSource(this.context.source(), this.reviewed.source));
    if (stale || this.view.phase === "reviewing") this.reviewInvalidated = true;
    this.publishView({
      stale: this.view.stale || stale || this.view.phase === "reviewing",
      // Before a review exists, false may mean the Project role is not loaded yet.
      publishDenied: this.reviewed
        ? !this.reviewed.canPublish || !this.context.canPublish()
        : this.view.publishDenied,
    });
  }

  async review(): Promise<DocumentPublicationReview | null> {
    if (!this.readAllowed() || this.attempt || this.view.phase === "reviewing")
      return null;
    const current = this.context.source();
    if (!this.context.online() || !current) {
      this.publishView({
        phase: "failed",
        stale: true,
        error: "Save and reconnect before reviewing this Document.",
      });
      return null;
    }
    const frozenSource = structuredClone(current),
      serial = ++this.serial;
    this.reviewed = null;
    this.reviewInvalidated = false;
    this.publishView({ ...initial(), phase: "reviewing" });
    try {
      const raw = await this.receive(
        `/api/contents/${this.contentId}/publication-review`,
      );
      if (this.disposed || serial !== this.serial || !this.readAllowed())
        return null;
      const review = await this.validReview(raw);
      if (this.disposed || serial !== this.serial || !this.readAllowed())
        return null;
      if (
        this.reviewInvalidated ||
        !this.context.online() ||
        !sameSource(frozenSource, review.source) ||
        !sameSource(this.context.source(), review.source)
      ) {
        this.publishView({
          phase: "failed",
          review: null,
          stale: true,
          error: "The saved Document changed. Review its current content.",
        });
        return null;
      }
      this.reviewed = review;
      this.publishView({
        phase: "review",
        review: structuredClone(review),
        stale: false,
        publishDenied: !review.canPublish || !this.context.canPublish(),
        error: "",
      });
      return structuredClone(review);
    } catch (error) {
      if (!this.disposed && serial === this.serial) this.fail(error, false);
      return null;
    }
  }

  private async validReview(raw: unknown): Promise<DocumentPublicationReview> {
    const value = exact(raw, [
      "content",
      "draft",
      "source",
      "readiness",
      "canPublish",
      "latestPublication",
      "publications",
      "changedSincePublication",
    ]);
    const content = exact(value.content, [
      "id",
      "projectId",
      "kind",
      "title",
      "generation",
      "revision",
    ]);
    const review = structuredClone(raw) as DocumentPublicationReview;
    validateDraftCover(review.draft.cover);
    validateDocumentIcon(review.draft.icon);
    canonicalDocumentPublicationProposal({
      contentId: this.contentId,
      ...review.source,
    });
    if (
      content.id !== this.contentId ||
      content.projectId !== this.projectId ||
      content.kind !== "document" ||
      review.draft.kind !== "document" ||
      content.title !== review.draft.title ||
      content.generation !== review.source.generation ||
      content.revision !== review.source.revision ||
      typeof review.canPublish !== "boolean" ||
      ![true, false, null].includes(review.changedSincePublication) ||
      (await digest(review.draft)) !== review.source.draftDigest
    )
      throw new Error("The saved Document review could not be confirmed.");
    const readiness = exact(review.readiness, [
      "ready",
      "issues",
      "counts",
      "assetIds",
    ]);
    const local = documentPublicationReadiness(review.draft);
    exact(readiness.counts, [
      "sectionCount",
      "blockCount",
      "stepCount",
      "mediaCount",
      "substantiveBlockCount",
    ]);
    if (
      !Array.isArray(review.readiness.issues) ||
      !Array.isArray(review.readiness.assetIds) ||
      JSON.stringify(review.readiness.assetIds) !==
        JSON.stringify(local.assetIds) ||
      Object.entries(local.counts).some(
        ([key, count]) =>
          (readiness.counts as Record<string, unknown>)[key] !== count,
      )
    )
      throw new Error("The publication readiness could not be confirmed.");
    const coverIssues = new Set<string>();
    for (const issue of review.readiness.issues) {
      if (issue.location?.field === "cover") {
        exact(issue, ["code", "location", "assetId"]);
        exact(issue.location, ["field"]);
        if (issue.code !== "media-unavailable" || !review.draft.cover || issue.assetId !== review.draft.cover.assetId || coverIssues.has(issue.assetId))
          throw new Error("The publication issue could not be confirmed.");
        coverIssues.add(issue.assetId);
        continue;
      }
      if (
        issue.code === "title-required" ||
        issue.code === "content-required"
      ) {
        exact(issue, ["code", "location"]);
        const location = exact(issue.location, ["field"]);
        if (
          location.field !==
          (issue.code === "title-required" ? "title" : "sections")
        )
          throw new Error("The publication issue could not be confirmed.");
      } else {
        exact(issue, ["code", "location", "assetId"]);
        const location = exact(issue.location, [
          "field",
          "sectionId",
          "blockId",
        ]);
        const block = review.draft.sections
          .find((section) => section.id === location.sectionId)
          ?.blocks.find((block) => block.id === location.blockId);
        if (
          !["media-unavailable", "crop-unpreviewable"].includes(issue.code) ||
          !["step", "gif"].includes(block?.type ?? "") ||
          !block ||
          !("assetId" in block) ||
          issue.assetId !== block.assetId ||
          location.field !==
            (issue.code === "crop-unpreviewable" ? "crop" : "image") ||
          (issue.code === "crop-unpreviewable" &&
            (block.type !== "step" || !block.crop))
        )
          throw new Error("The publication issue could not be confirmed.");
      }
    }
    if (
      local.issues.some(
        (required) =>
          !review.readiness.issues.some(
            (issue) => issue.code === required.code,
          ),
      ) ||
      review.readiness.ready !==
        (local.ready && review.readiness.issues.length === 0)
    )
      throw new Error("The publication readiness could not be confirmed.");
    if (!Array.isArray(review.publications))
      throw new Error("The published versions could not be confirmed.");
    const publications = review.publications.map(value => validateDocumentPublicationOperation({
      operationId: "00000000-0000-4000-8000-000000000000", publication: value,
    }).publication);
    const seen = new Set<string>();
    for (const [index, publication] of publications.entries()) {
      const previous = publications[index - 1];
      if (publication.contentId !== this.contentId || publication.projectId !== this.projectId || seen.has(publication.id) ||
        previous && (publication.publishedAt > previous.publishedAt || publication.publishedAt === previous.publishedAt && publication.id > previous.id))
        throw new Error("The published versions could not be confirmed.");
      seen.add(publication.id);
    }
    if (review.latestPublication !== null) {
      const publication = validateDocumentPublicationOperation({
        operationId: "00000000-0000-4000-8000-000000000000",
        publication: review.latestPublication,
      }).publication;
      if (
        JSON.stringify(publication) !== JSON.stringify(publications[0]) ||
        review.changedSincePublication !==
          (publication.source.draftDigest !== review.source.draftDigest)
      )
        throw new Error("The existing publication could not be confirmed.");
    } else if (publications.length || review.changedSincePublication !== null)
      throw new Error("The existing publication could not be confirmed.");
    return review;
  }

  async publish(): Promise<DocumentPublicationOperation | null> {
    if (!this.readAllowed() || this.attempt || this.view.phase === "reviewing")
      return null;
    if (
      !this.reviewed ||
      this.view.stale ||
      !this.context.online() ||
      !sameSource(this.context.source(), this.reviewed.source)
    ) {
      this.publishView({
        phase: "failed",
        stale: true,
        error: "Review the current saved Document before publishing.",
      });
      return null;
    }
    if (!this.context.canPublish() || !this.reviewed.canPublish) {
      this.publishView({
        phase: "failed",
        publishDenied: true,
        error: "Publishing requires a Project Owner, Project Admin or Organization Admin.",
      });
      return null;
    }
    if (!this.reviewed.readiness.ready) {
      this.publishView({ error: "Fix the review issues before publishing." });
      return null;
    }
    const attempt: Attempt = {
      operationId: crypto.randomUUID(),
      review: structuredClone(this.reviewed),
    };
    this.attempt = attempt;
    this.publishView({ phase: "pending", operation: null, error: "" });
    return this.resolve(attempt, false);
  }

  async check(): Promise<DocumentPublicationOperation | null> {
    if (!this.readAllowed() || !this.attempt || this.view.phase !== "unknown")
      return null;
    if (!this.context.online()) {
      this.publishView({ error: "Reconnect to check the publication result." });
      return null;
    }
    const attempt = this.attempt;
    this.publishView({ phase: "pending", error: "" });
    return this.resolve(attempt, true);
  }

  private async resolve(
    attempt: Attempt,
    checking: boolean,
  ): Promise<DocumentPublicationOperation | null> {
    if (!this.readAllowed() || this.attempt !== attempt) return null;
    if (checking && !this.context.online()) {
      this.publishView({
        phase: "unknown",
        error: "Reconnect to check the publication result.",
      });
      return null;
    }
    if (
      !checking &&
      (!this.context.online() ||
        !this.context.canPublish() ||
        this.view.stale ||
        !sameSource(this.context.source(), attempt.review.source))
    ) {
      this.attempt = null;
      this.publishView({
        phase: "failed",
        stale: true,
        publishDenied: !this.context.canPublish(),
        error: "Review the current saved Document before publishing.",
      });
      return null;
    }
    let received = false;
    try {
      const path = `/api/contents/${this.contentId}/publication-operations/${attempt.operationId}`;
      const raw = await this.receive(
        path,
        checking ? undefined : structuredClone(attempt.review.source),
      );
      if (this.disposed || this.attempt !== attempt || !this.readAllowed())
        return null;
      received = true;
      const status = exact(raw, ["operation"]);
      if (checking && status.operation === null) {
        this.attempt = null;
        this.reviewed = null;
        this.publishView({
          phase: "failed",
          review: null,
          stale: true,
          error:
            "No publication was created. Review the current Document before trying again.",
        });
        return null;
      }
      const operation = validateDocumentPublicationOperation(status.operation);
      const publication = operation.publication,
        source = attempt.review;
      if (
        operation.operationId !== attempt.operationId ||
        publication.contentId !== this.contentId ||
        publication.projectId !== this.projectId ||
        !sameSource(publication.source, source.source) ||
        publication.title !== source.draft.title ||
        publication.summary !== source.draft.summary ||
        (
          ["sectionCount", "blockCount", "stepCount", "mediaCount"] as const
        ).some((key) => publication[key] !== source.readiness.counts[key])
      )
        throw new Error("The publication result could not be confirmed.");
      this.attempt = null;
      this.reviewed = null;
      this.publishView({
        phase: "confirmed",
        operation: structuredClone(operation),
        error: "",
        publishDenied: !this.context.canPublish(),
      });
      return structuredClone(operation);
    } catch (error) {
      if (this.disposed || this.attempt !== attempt) return null;
      if (!this.readAllowed()) return null;
      if (error instanceof ApiError && [401, 404].includes(error.status)) {
        this.clearAccess(contentError(error));
      } else if (checking || received || contentUnknown(error)) {
        // A failed exact read never establishes absence and cannot release the UUID.
        this.publishView({
          phase: "unknown",
          error:
            "The publication result is unknown. Check its status before trying again.",
        });
      } else {
        this.attempt = null;
        this.fail(error, true);
      }
      return null;
    }
  }

  dismissError() {
    if (!this.readAllowed() || this.attempt) return;
    this.publishView({ error: "" });
  }
  destroy() {
    this.disposed = true;
    this.serial++;
    this.cancelRequest?.();
    this.reviewed = null;
    this.attempt = null;
    this.view = initial();
  }
}
