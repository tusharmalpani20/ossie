import {
  canonicalDocumentPublicationProposal,
  type Draft,
  type DocumentPublicationProposal,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { Project } from "./projects-api";

export type DocumentPublicationSourceContext = {
  generation(): number;
  safe(): boolean;
  canRead(): boolean;
  currentDraft(): Draft | null;
  onAccessLost(): void;
};
export async function publicationDraftDigest(
  canonical: string,
): Promise<string> {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(canonical),
      ),
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
type Candidate = { canonical: string; source: DocumentPublicationProposal };

/** Retains a durable revision only for an explicitly inspected identical mounted snapshot. */
export class DocumentPublicationSource {
  private candidate: Candidate | null = null;
  private observed: string | null = null;
  private role: Project["role"] | null = null;
  private readable = true;
  private sequence = 0;
  private disposed = false;
  private busy = false;
  private cancellations = new Set<() => void>();

  constructor(
    private contentId: string,
    private projectId: string,
    private context: DocumentPublicationSourceContext,
    private request: typeof api = api,
    private hash: (
      canonical: string,
    ) => Promise<string> = publicationDraftDigest,
  ) {}
  canPublish(): boolean {
    return this.role === "admin" || this.role === "owner";
  }
  canRead(): boolean {
    return !this.disposed && this.readable && this.context.canRead();
  }
  private canonical(): string | null {
    if (!this.canRead() || !this.context.safe()) return null;
    const draft = this.context.currentDraft();
    return draft?.kind === "document" ? JSON.stringify(draft) : null;
  }
  source(): DocumentPublicationProposal | null {
    if (
      !this.candidate ||
      this.context.generation() !== this.candidate.source.generation ||
      this.canonical() !== this.candidate.canonical
    )
      return null;
    return { ...this.candidate.source };
  }
  private invalidate() {
    this.sequence++;
    this.candidate = null;
    this.busy = false;
    for (const cancel of this.cancellations) cancel();
    this.cancellations.clear();
  }
  /** Equality uses canonical bytes, so identical collaboration rerenders are harmless. */
  observe(): boolean {
    if (this.disposed) return false;
    if (!this.context.canRead()) {
      const hadAccess = this.readable;
      this.readable = false;
      this.observed = null;
      this.role = null;
      this.invalidate();
      return hadAccess;
    }
    const canonical = this.canonical();
    const key =
      canonical === null ? null : `${this.context.generation()}:${canonical}`;
    const changed = this.observed !== key;
    if (changed) this.invalidate();
    this.observed = key;
    return changed;
  }
  private async wait<T>(promise: Promise<T>): Promise<T> {
    let cancel!: () => void;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(new Error("The publication review was closed."));
    });
    this.cancellations.add(cancel);
    try {
      return await Promise.race([promise, cancelled]);
    } finally {
      this.cancellations.delete(cancel);
    }
  }
  private receive<T>(path: string): Promise<T> {
    return this.wait(this.request<T>(path));
  }
  private assertCurrent(
    sequence: number,
    generation: number,
    canonical: string,
  ) {
    if (
      this.disposed ||
      sequence !== this.sequence ||
      this.context.generation() !== generation ||
      this.canonical() !== canonical
    )
      throw new Error(
        "The saved Document changed. Review its current content.",
      );
  }
  async prepare(): Promise<DocumentPublicationProposal | null> {
    if (this.disposed || this.busy) return null;
    this.observe();
    const canonical = this.canonical(),
      generation = this.context.generation();
    if (canonical === null)
      throw new Error("Save and reconnect before reviewing this Document.");
    this.invalidate();
    const sequence = this.sequence;
    this.busy = true;
    try {
      const results = await Promise.allSettled([
        this.receive<ContentReceipt>(
          `/api/contents/${encodeURIComponent(this.contentId)}`,
        ),
        this.receive<{ project: Project }>(
          `/api/projects/${encodeURIComponent(this.projectId)}`,
        ),
      ]);
      const fullDenial = results.find(
        (result) =>
          result.status === "rejected" &&
          result.reason instanceof ApiError &&
          [401, 404].includes(result.reason.status),
      );
      if (fullDenial?.status === "rejected") throw fullDenial.reason;
      const failure = results.find((result) => result.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
      this.assertCurrent(sequence, generation, canonical);
      if (
        results[0]!.status !== "fulfilled" ||
        results[1]!.status !== "fulfilled"
      )
        throw new Error("The saved source could not be confirmed.");
      const receipt = results[0]!.value,
        project = results[1]!.value.project;
      if (
        !project ||
        project.id !== this.projectId ||
        !["admin", "owner", "member"].includes(project.role) ||
        project.deletedAt ||
        receipt.content.id !== this.contentId ||
        receipt.content.projectId !== this.projectId ||
        receipt.content.kind !== "document" ||
        receipt.draft.kind !== "document" ||
        receipt.content.generation !== generation ||
        receipt.content.title !== receipt.draft.title ||
        receipt.content.summary !== receipt.draft.summary ||
        JSON.stringify(receipt.draft) !== canonical
      )
        throw new Error(
          "The saved Document changed. Review its current content.",
        );
      // Check both sides of the asynchronous digest; no initial receipt revision is reused.
      this.assertCurrent(sequence, generation, canonical);
      const draftDigest = await this.wait(this.hash(canonical));
      this.assertCurrent(sequence, generation, canonical);
      const source = {
        generation,
        revision: receipt.content.revision,
        draftDigest,
      };
      canonicalDocumentPublicationProposal({
        contentId: this.contentId,
        ...source,
      });
      this.candidate = { canonical, source };
      this.role = project.role;
      return { ...source };
    } catch (error) {
      if (!this.disposed && sequence === this.sequence) {
        this.candidate = null;
        if (error instanceof ApiError && [401, 404].includes(error.status)) {
          this.readable = false;
          this.role = null;
          this.observed = null;
          this.invalidate();
          this.context.onAccessLost();
        } else if (error instanceof ApiError && error.status === 403)
          this.role = null;
      }
      if (this.disposed || sequence !== this.sequence) return null;
      throw error;
    } finally {
      if (sequence === this.sequence) this.busy = false;
    }
  }
  clear() {
    this.invalidate();
    this.observed = null;
    this.role = null;
  }
  loseAccess() {
    this.readable = false;
    this.clear();
  }
  destroy() {
    this.disposed = true;
    this.clear();
  }
}
