import { demoPublicationRequest, validateDemoPublicationDraft, type DemoPublicationRequest } from "./demo-publication-response";
export type { DemoPublicationRequest } from "./demo-publication-response";
import {
  canonicalDemoPublicationProposal,
  demoPublicationReadiness,
  validateDemoPublicationOperation,
  type DemoPublicationOperation,
  type DemoPublicationProposal,
  type DemoPublicationReview,
} from "@ossie/shared";
import { ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";

export type DemoPublicationContext = {
  /** Null while the editor has unsaved work or cannot identify its saved source. */
  source(): DemoPublicationProposal | null;
  actorId(): string | null;
  online(): boolean;
  canPublish(): boolean;
  canRead(): boolean;
};
export type DemoPublicationView = {
  phase:
    | "idle"
    | "reviewing"
    | "review"
    | "pending"
    | "unknown"
    | "confirmed"
    | "failed";
  review: DemoPublicationReview | null;
  operation: DemoPublicationOperation | null;
  stale: boolean;
  publishDenied: boolean;
  accessDenied: boolean;
  error: string;
};
type Attempt = { operationId: string; actorId: string; review: DemoPublicationReview };
const initial = (): DemoPublicationView => ({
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
  a: DemoPublicationProposal | null,
  b: DemoPublicationProposal,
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

export type DemoPublicationDeadline = (expire: () => void) => () => void;
const productionDeadline: DemoPublicationDeadline = expire => {
 const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer);
};

/** Publication has its own outcome lifecycle and never applies an editor update or Undo entry. */
export class DemoPublicationController {
  view: DemoPublicationView = initial();
  private reviewed: DemoPublicationReview | null = null;
  private attempt: Attempt | null = null;
  private disposed = false;
  private serial = 0;
  private reviewInvalidated = false;
  private cancelRequest: (() => void) | null = null;
  private actorId: string | null;

  constructor(
    private contentId: string,
    private projectId: string,
    private context: DemoPublicationContext,
    private changed: () => void,
    private request: DemoPublicationRequest = demoPublicationRequest,
    private deadline: DemoPublicationDeadline = productionDeadline,
  ) { this.actorId = context.actorId(); }

  private publishView(patch: Partial<DemoPublicationView>) {
    if (this.disposed) return;
    this.view = { ...this.view, ...patch };
    this.changed();
  }
  private readAllowed(): boolean {
    if (this.disposed) return false;
    if (this.context.canRead() && this.actorId !== null && this.context.actorId() === this.actorId) return true;
    this.clearAccess("This Demo is unavailable.");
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
    if (error instanceof ApiError && ([401, 404].includes(error.status) || !publishing && error.status === 403)) {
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
    const abort = new AbortController();
    let cancel!: () => void;
    let settled = false;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancel = () => { if (settled) return; abort.abort(); reject(new ApiError("The publication request was closed.")); };
    });
    this.cancelRequest = cancel;
    const cancelDeadline = this.deadline(cancel);
    try {
      return await Promise.race([this.request<unknown>(path, body, { signal: abort.signal }), cancelled]);
    } finally {
      settled = true;
      cancelDeadline();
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

  async review(): Promise<DemoPublicationReview | null> {
    if (!this.readAllowed() || this.attempt || this.view.phase === "reviewing")
      return null;
    const current = this.context.source();
    if (!this.context.online() || !current) {
      this.publishView({
        phase: "failed",
        stale: true,
        error: "Save and reconnect before reviewing this Demo.",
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
          error: "The saved Demo changed. Review its current content.",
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
      return this.readAllowed() && serial === this.serial ? structuredClone(review) : null;
    } catch (error) {
      if (!this.disposed && serial === this.serial) this.fail(error, false);
      return null;
    }
  }

  private async validReview(raw: unknown): Promise<DemoPublicationReview> {
    const value = exact(raw, [
      "content",
      "draft",
      "source",
      "readiness",
      "canPublish",
      "publications",
      "latestPublication",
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
    const review = structuredClone(raw) as DemoPublicationReview;
    validateDemoPublicationDraft(review.draft);
    canonicalDemoPublicationProposal({
      contentId: this.contentId,
      ...review.source,
    });
    if (
      content.id !== this.contentId ||
      content.projectId !== this.projectId ||
      content.kind !== "demo" ||
      review.draft.kind !== "demo" ||
      content.title !== review.draft.title ||
      content.generation !== review.source.generation ||
      content.revision !== review.source.revision ||
      typeof review.canPublish !== "boolean" ||
      ![true, false, null].includes(review.changedSincePublication) ||
      (await digest(review.draft)) !== review.source.draftDigest
    )
      throw new Error("The saved Demo review could not be confirmed.");
    const readiness = exact(review.readiness, [
      "ready",
      "issues",
      "counts",
      "assetIds",
    ]);
    const local = demoPublicationReadiness(review.draft);
    exact(readiness.counts, [
      "chapterCount",
      "screenCount",
      "overlayCount",
      "mediaCount",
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
    const localKeys = new Set(local.issues.map(issue => JSON.stringify(issue)));
    const seen = new Set<string>();
    for (const issue of review.readiness.issues) {
      const required = local.issues.find(required => issue.code === required.code &&
        Object.entries(required.location).every(([field, value]) => (issue.location as unknown as Record<string, unknown>)[field] === value));
      if (required) {
        exact(issue, ["code", "location"]); exact(issue.location, Object.keys(required.location));
        const key = JSON.stringify(required);
        if (seen.has(key)) throw new Error("The publication issue could not be confirmed.");
        seen.add(key); continue;
      }
      const value = exact(issue, ["code", "location", "assetId"]);
      if (issue.location?.field === "cover") {
        exact(issue.location, ["field"]);
        if (issue.code !== "media-unavailable" || !review.draft.cover || value.assetId !== review.draft.cover.assetId)
          throw new Error("The publication issue could not be confirmed.");
        const key = JSON.stringify({code:issue.code,field:"cover",assetId:value.assetId});
        if (seen.has(key)) throw new Error("The publication issue could not be confirmed.");
        seen.add(key); continue;
      }
      const location = exact(issue.location, ["field", "chapterId", "screenId"]);
      const screen = review.draft.chapters.find(chapter => chapter.id === location.chapterId)?.screens.find(screen => screen.id === location.screenId);
      if (!["media-unavailable", "image-dimensions-mismatch"].includes(issue.code) ||
        !screen || 'cardKind' in screen || value.assetId !== screen.assetId || location.field !== "image")
        throw new Error("The publication issue could not be confirmed.");
      const key = JSON.stringify({code:issue.code,field:location.field,chapterId:location.chapterId,screenId:location.screenId,assetId:value.assetId});
      if (seen.has(key)) throw new Error("The publication issue could not be confirmed.");
      seen.add(key);
    }
    // Every locally derived navigation/accessibility issue must be present at its
    // exact target. A same-code issue elsewhere cannot conceal a broken route.
    if ([...localKeys].some(key => !seen.has(key)) ||
      review.readiness.ready !== (local.ready && review.readiness.issues.length === 0))
      throw new Error("The publication readiness could not be confirmed.");
    if (!Array.isArray(review.publications))
      throw new Error("The published versions could not be confirmed.");
    const publications = review.publications.map(value => validateDemoPublicationOperation({
      operationId: "00000000-0000-4000-8000-000000000000", publication: value,
    }).publication);
    const publicationIds = new Set<string>();
    for (const [index, publication] of publications.entries()) {
      const previous = publications[index - 1];
      if (publication.contentId !== this.contentId || publication.projectId !== this.projectId || publicationIds.has(publication.id) ||
        previous && (publication.publishedAt > previous.publishedAt || publication.publishedAt === previous.publishedAt && publication.id > previous.id))
        throw new Error("The published versions could not be confirmed.");
      publicationIds.add(publication.id);
    }
    if (review.latestPublication !== null) {
      const publication = validateDemoPublicationOperation({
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

  async publish(): Promise<DemoPublicationOperation | null> {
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
        error: "Review the current saved Demo before publishing.",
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
      actorId: this.actorId!,
      review: structuredClone(this.reviewed),
    };
    this.attempt = attempt;
    this.publishView({ phase: "pending", operation: null, error: "" });
    return this.resolve(attempt, false);
  }

  async check(): Promise<DemoPublicationOperation | null> {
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
  ): Promise<DemoPublicationOperation | null> {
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
        error: "Review the current saved Demo before publishing.",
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
            "No publication was created. Review the current Demo before trying again.",
        });
        return null;
      }
      const operation = validateDemoPublicationOperation(status.operation);
      const publication = operation.publication,
        source = attempt.review;
      if (
        operation.operationId !== attempt.operationId ||
        publication.contentId !== this.contentId ||
        publication.projectId !== this.projectId ||
        publication.publishedBy.id !== attempt.actorId ||
        !sameSource(publication.source, source.source) ||
        publication.title !== source.draft.title ||
        publication.summary !== source.draft.summary ||
        (
          ["chapterCount", "screenCount", "overlayCount", "mediaCount"] as const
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
      return this.readAllowed() ? structuredClone(operation) : null;
    } catch (error) {
      if (this.disposed || this.attempt !== attempt) return null;
      if (!this.readAllowed()) return null;
      if (error instanceof ApiError && ([401, 404].includes(error.status) || checking && error.status === 403)) {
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
