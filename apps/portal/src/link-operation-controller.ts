import {
  type DocumentLinkCreateProposal,
  type DocumentLinkRevokeProposal,
  type DocumentLinkRenameProposal,
  type DocumentLinkOperation,
  type DemoLinkOperation,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { contentError, contentUnknown } from "./content-types";

export const linkSlugConflictMessage = "This public Link slug or URL has already been used.";

// Each concrete wrapper fixes its validator bundle; raw receipts never change kind.
export type LinkValidators<T extends DocumentLinkOperation | DemoLinkOperation> = {
  create(value: unknown): DocumentLinkCreateProposal;
  revoke(value: unknown): DocumentLinkRevokeProposal;
  rename(value: unknown): DocumentLinkRenameProposal;
  status(value: unknown): { operation: T | null };
};

export type LinkContext = {
  canManage(): boolean;
  canRead(): boolean;
  online(): boolean;
};
export type LinkProposal =
  | { action: "create"; value: DocumentLinkCreateProposal }
  | { action: "revoke"; value: DocumentLinkRevokeProposal }
  | { action: "rename"; value: DocumentLinkRenameProposal };
export type LinkView<T extends DocumentLinkOperation | DemoLinkOperation> = {
  phase: "idle" | "pending" | "unknown" | "confirmed" | "failed";
  proposal: LinkProposal | null;
  operation: T | null;
  managementDenied: boolean;
  accessDenied: boolean;
  absent: boolean;
  tombstoned: boolean;
  error: string;
  /** Frozen value rejected by a confirmed Create collision, never an uncertain outcome. */
  slugConflict: string | null;
};
type Attempt = { operationId: string; proposal: LinkProposal };
const initial = <T extends DocumentLinkOperation | DemoLinkOperation>():
  LinkView<T> => ({
  phase: "idle",
  proposal: null,
  operation: null,
  managementDenied: false,
  accessDenied: false,
  absent: false,
  tombstoned: false,
  error: "",
  slugConflict: null,
});

/** Link outcomes are independent of the mutable Draft and its actor Undo history. */
export class LinkController<T extends DocumentLinkOperation | DemoLinkOperation> {
  view: LinkView<T> = initial<T>();
  private attempt: Attempt | null = null;
  private disposed = false;
  private accessLost = false;
  private cancelRequest: (() => void) | null = null;
  constructor(
    private contentId: string,
    private projectId: string,
    private context: LinkContext,
    private changed: () => void,
    private validators: LinkValidators<T>,
    private contentLabel: "Document" | "Demo",
    private request: typeof api = api,
  ) {}
  private publish(patch: Partial<LinkView<T>>) {
    if (this.disposed) return;
    this.view = { ...this.view, ...patch };
    this.changed();
  }
  private clearAccess(error: string) {
    this.accessLost = true;
    this.attempt = null;
    this.cancelRequest?.();
    this.publish({ ...initial<T>(), phase: "failed", accessDenied: true, error });
  }
  private readable(): boolean {
    if (this.disposed || this.accessLost) return false;
    if (this.context.canRead()) return true;
    this.clearAccess(`This ${this.contentLabel} is unavailable.`);
    return false;
  }
  /** Current local restrictions may deny writes but cannot release an uncertain outcome. */
  contextChanged() {
    if (!this.readable()) return;
    if (!this.context.canManage()) this.publish({ managementDenied: true });
  }
  /** Call only after a fresh authoritative list/review has established current permissions. */
  permissionsReviewed() {
    if (!this.readable()) return;
    this.publish({ managementDenied: !this.context.canManage() });
  }
  create(value: DocumentLinkCreateProposal): Promise<T | null> {
    return this.submit("create", value);
  }
  revoke(value: DocumentLinkRevokeProposal): Promise<T | null> {
    return this.submit("revoke", value);
  }
  rename(value: DocumentLinkRenameProposal): Promise<T | null> {
    return this.submit("rename", value);
  }
  private async submit(
    action: "create" | "revoke" | "rename",
    value: DocumentLinkCreateProposal | DocumentLinkRevokeProposal | DocumentLinkRenameProposal,
  ): Promise<T | null> {
    if (!this.readable() || this.attempt) return null;
    let proposal: LinkProposal;
    try {
      proposal =
        action === "create"
          ? { action, value: this.validators.create(value) }
          : action === "rename"
            ? { action, value: this.validators.rename(value) }
            : { action, value: this.validators.revoke(value) };
    } catch (error) {
      this.publish({ phase: "failed", error: contentError(error), slugConflict: null });
      return null;
    }
    const proposalView = {
      proposal: structuredClone(proposal),
      operation: null,
      absent: false,
      tombstoned: false,
      error: "",
      slugConflict: null,
    };
    if (!this.context.online()) {
      this.publish({
        ...proposalView,
        phase: "failed",
        error: "Reconnect before changing a public Link.",
      });
      return null;
    }
    if (!this.context.canManage() || this.view.managementDenied) {
      this.publish({
        ...proposalView,
        phase: "failed",
        managementDenied: true,
        error:
          "Managing public Links requires a Project Owner, Project Admin or Organization Admin.",
      });
      return null;
    }
    const attempt = {
      operationId: crypto.randomUUID(),
      proposal: structuredClone(proposal),
    };
    this.attempt = attempt;
    // Lock the frozen attempt before notifying a caller that may synchronously act.
    this.publish({ ...proposalView, phase: "pending" });
    return this.resolve(attempt, false);
  }
  async check(): Promise<T | null> {
    if (!this.readable() || !this.attempt || this.view.phase !== "unknown")
      return null;
    if (!this.context.online()) {
      this.publish({ error: "Reconnect to check this Link operation." });
      return null;
    }
    const attempt = this.attempt;
    this.publish({ phase: "pending", error: "" });
    return this.resolve(attempt, true);
  }
  private async receive(path: string, body?: unknown): Promise<unknown> {
    let cancel!: () => void;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(new Error("The Link operation was closed."));
    });
    this.cancelRequest = cancel;
    try {
      return await Promise.race([this.request<unknown>(path, body), cancelled]);
    } finally {
      if (this.cancelRequest === cancel) this.cancelRequest = null;
    }
  }
  private accept(raw: unknown, attempt: Attempt): T | null {
    const operation = this.validators.status(raw).operation;
    if (!operation) return null;
    const link = operation.link,
      proposal = attempt.proposal;
    if (
      operation.operationId !== attempt.operationId ||
      operation.action !== proposal.action ||
      link.contentId !== this.contentId ||
      link.projectId !== this.projectId
    )
      throw new Error("This Link operation could not be confirmed.");
    if (proposal.action === "create") {
      if (
        link.publicationId !== proposal.value.publicationId ||
        link.name !== proposal.value.name ||
        link.slug !== proposal.value.slug ||
        link.expiresAt !== proposal.value.expiresAt
      )
        throw new Error(
          "This Link creation does not match the reviewed proposal.",
        );
    } else {
      if (link.id !== proposal.value.linkId || link.revision !== proposal.value.revision + 1)
        throw new Error("This Link change does not match the reviewed revision.");
      if (proposal.action === "rename" && link.name !== proposal.value.name)
        throw new Error("This Link name does not match the reviewed proposal.");
    }
    return operation;
  }
  private async resolve(
    attempt: Attempt,
    checking: boolean,
  ): Promise<T | null> {
    if (!this.readable() || this.attempt !== attempt) return null;
    if (!this.context.online()) {
      if (!checking) this.attempt = null;
      this.publish({
        phase: checking ? "unknown" : "failed",
        error: "Reconnect to continue this Link operation.",
      });
      return null;
    }
    if (
      !checking &&
      (!this.context.canManage() || this.view.managementDenied)
    ) {
      this.attempt = null;
      this.publish({
        phase: "failed",
        managementDenied: true,
        error:
          "Managing public Links requires a Project Owner, Project Admin or Organization Admin.",
      });
      return null;
    }
    let received = false;
    try {
      const family =
        attempt.proposal.action === "create"
          ? "link-operations"
          : attempt.proposal.action === "rename"
            ? "link-rename-operations"
            : "link-revoke-operations";
      const path = `/api/contents/${encodeURIComponent(this.contentId)}/${family}/${attempt.operationId}`;
      const raw = await this.receive(
        path,
        checking ? undefined : structuredClone(attempt.proposal.value),
      );
      if (this.disposed || this.attempt !== attempt || !this.readable())
        return null;
      received = true;
      const operation = this.accept(raw, attempt);
      if (!operation) {
        if (!checking)
          throw new Error("This Link operation could not be confirmed.");
        this.attempt = null;
        this.publish({
          phase: "failed",
          absent: true,
          error:
            "The server confirmed this Link operation was not applied. Review your proposal before explicitly trying again.",
        });
        return null;
      }
      this.attempt = null;
      this.publish({
        phase: "confirmed",
        operation: structuredClone(operation),
        managementDenied:
          this.view.managementDenied || !this.context.canManage(),
        error: "",
      });
      return structuredClone(operation);
    } catch (error) {
      if (this.disposed || this.attempt !== attempt || !this.readable())
        return null;
      if (error instanceof ApiError && [401, 404].includes(error.status)) {
        this.clearAccess(contentError(error));
      } else if (error instanceof ApiError && error.status === 410) {
        this.attempt = null;
        this.publish({
          phase: "failed",
          tombstoned: true,
          error: contentError(error),
        });
      } else if (checking || received || contentUnknown(error)) {
        this.publish({
          phase: "unknown",
          managementDenied:
            this.view.managementDenied ||
            (error instanceof ApiError && error.status === 403),
          error:
            "This Link operation is not confirmed. Check its exact status before trying again.",
        });
      } else {
        this.attempt = null;
        this.publish({
          phase: "failed",
          managementDenied:
            this.view.managementDenied ||
            !this.context.canManage() ||
            (error instanceof ApiError && error.status === 403),
          error: contentError(error),
          slugConflict: attempt.proposal.action === "create" && error instanceof ApiError &&
            error.status === 409 && !!error.fields.slug && error.message === linkSlugConflictMessage
            ? attempt.proposal.value.slug : null,
        });
      }
      return null;
    }
  }
  dismissError() {
    if (!this.readable() || this.attempt) return;
    this.publish({ error: "", slugConflict: null });
  }
  destroy() {
    this.disposed = true;
    this.attempt = null;
    this.cancelRequest?.();
    this.view = initial<T>();
  }
}
