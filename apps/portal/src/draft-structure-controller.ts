import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";

type Operation = { operationId: string; generation: number };
type Receipt<T> = ContentReceipt & { operation: T | null; stateBase64: string };
export type StructureView = {
  pending: boolean;
  unknown: boolean;
  error: string;
  conflict: boolean;
};
const initial: StructureView = {
  pending: false,
  unknown: false,
  error: "",
  conflict: false,
};

/** A failed response keeps the exact UUID/proposal until its serialized status establishes an outcome. */
export class DraftStructureController<Proposal, Result extends Operation> {
  view = { ...initial };
  private attempt: {
    id: string;
    proposal: Proposal;
    resolve: (value: Result) => void;
    reject: (reason: Error) => void;
  } | null = null;
  private active = true;
  constructor(
    private readonly contentId: string,
    private readonly generation: number,
    private readonly doc: Y.Doc,
    private readonly provider: HocuspocusProvider,
    private readonly changed: () => void,
    private readonly authority: () => Promise<void>,
    private readonly allowed: () => boolean,
    private readonly request: typeof api = api,
    private readonly endpoint:
      | "move-operations"
      | "text-operations"
      | "section-move-operations"
      | "section-operations" = "move-operations",
    private readonly label = "move",
    private readonly matches: (
      proposal: Proposal,
      receipt: Result,
    ) => boolean = () => true,
  ) {}
  private publish() {
    if (this.active) this.changed();
  }
  async flush() {
    if (!this.allowed())
      throw new Error(
        "Reconnect and confirm the current Draft before changing its structure.",
      );
    this.provider.flushPendingUpdates();
    const until = Date.now() + 15000;
    while (this.provider.unsyncedChanges > 0) {
      if (!this.active || !this.allowed())
        throw new Error(
          "Changes need server confirmation before the structure can change.",
        );
      if (Date.now() > until)
        throw new Error(
          "Changes are still awaiting server confirmation. Keep the proposal and retry when saved.",
        );
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  private accept(value: Receipt<Result>) {
    if (!this.active || !this.attempt) return;
    if (
      value.content.id !== this.contentId ||
      value.content.generation !== this.generation ||
      !value.operation ||
      value.operation.operationId !== this.attempt.id ||
      value.operation.generation !== this.generation ||
      !this.matches(this.attempt.proposal, value.operation)
    )
      throw new Error(`The ${this.label} receipt could not be confirmed.`);
    const bytes = Uint8Array.from(atob(value.stateBase64), (char) =>
      char.charCodeAt(0),
    );
    // Provider-origin updates are already committed remotely, excluded from own native Undo and outbound echo.
    Y.applyUpdate(this.doc, bytes, this.provider);
    const attempt = this.attempt;
    this.attempt = null;
    this.view = { ...initial };
    attempt.resolve(value.operation);
    this.publish();
  }
  private async send() {
    const attempt = this.attempt;
    if (!attempt || !this.active) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<Receipt<Result>>(
        `/api/contents/${encodeURIComponent(this.contentId)}/${this.endpoint}/${attempt.id}`,
        attempt.proposal,
      );
      if (this.active && this.attempt === attempt) this.accept(value);
    } catch (reason) {
      if (!this.active || this.attempt !== attempt) return;
      if (
        !(reason instanceof ApiError) ||
        !reason.status ||
        reason.status >= 500
      ) {
        this.view = {
          pending: false,
          unknown: true,
          conflict: false,
          error: `The ${this.label} outcome is unconfirmed. Check its exact status before changing or retrying it.`,
        };
      } else {
        this.attempt = null;
        this.view = {
          pending: false,
          unknown: false,
          conflict: reason.status === 409,
          error: reason.message,
        };
        attempt.reject(reason);
      }
    } finally {
      if (this.active) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  async submit(build: (current: ContentReceipt) => Proposal): Promise<Result> {
    if (this.attempt || this.view.pending)
      throw new Error(`Resolve the current ${this.label} first.`);
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const receipt = await this.request<ContentReceipt>(
        `/api/contents/${encodeURIComponent(this.contentId)}`,
      );
      if (receipt.content.generation !== this.generation)
        await this.authority();
      if (
        !this.active ||
        !this.allowed() ||
        receipt.content.generation !== this.generation
      )
        throw new Error(
          "The Draft changed. Reopen its current generation before changing its structure.",
        );
      return await new Promise<Result>((resolve, reject) => {
        this.attempt = {
          id: crypto.randomUUID(),
          proposal: build(receipt),
          resolve,
          reject,
        };
        void this.send();
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error
            ? reason.message
            : `The ${this.label} failed.`;
        this.publish();
      }
      if (
        reason instanceof ApiError &&
        [401, 403, 404, 409, 410].includes(reason.status)
      )
        await this.authority();
      throw reason;
    }
  }
  async check() {
    const attempt = this.attempt;
    if (!attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const receipt = await this.request<Receipt<Result>>(
        `/api/contents/${encodeURIComponent(this.contentId)}/${this.endpoint}/${attempt.id}?generation=${this.generation}`,
      );
      if (!this.active || this.attempt !== attempt) return;
      if (receipt.operation) this.accept(receipt);
      else {
        if (
          receipt.content.id !== this.contentId ||
          receipt.content.generation !== this.generation
        ) {
          await this.authority();
          throw new Error(
            `The ${this.label} belongs to an older Draft. Its outcome must be resolved in that generation.`,
          );
        }
        // Positive absence permits only this immutable proposal, never a replacement UUID.
        await this.send();
      }
    } catch (reason) {
      if (!this.active) return;
      this.view.error =
        reason instanceof Error
          ? reason.message
          : `The ${this.label} status could not be checked.`;
      if (
        reason instanceof ApiError &&
        [401, 403, 404, 409, 410].includes(reason.status)
      )
        await this.authority();
    } finally {
      if (this.active) {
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
    this.view = { ...initial };
    this.attempt?.reject(new Error("The Draft room closed."));
    this.attempt = null;
  }
}
