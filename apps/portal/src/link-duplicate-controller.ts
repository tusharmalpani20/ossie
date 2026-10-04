import type { DocumentLinkCreateProposal, DocumentLinkOperation, DemoLinkOperation } from "@ossie/shared";
import { api } from "./api";
import { DocumentLinkController, type DocumentLinkView } from "./document-link-controller";
import { DemoLinkController, type DemoLinkView } from "./demo-link-controller";
import type { LinkContext } from "./link-operation-controller";

export type LinkDuplicateTarget = {
  projectId: string;
  contentId: string;
  kind: "document" | "demo";
  publicationId: string;
};
type DocumentTarget = LinkDuplicateTarget & { kind: "document" };
type DemoTarget = LinkDuplicateTarget & { kind: "demo" };
export type LinkDuplicateSnapshot =
  | { kind: null; target: null; view: null }
  | { kind: "document"; target: DocumentTarget; view: DocumentLinkView }
  | { kind: "demo"; target: DemoTarget; view: DemoLinkView };
type Runtime =
  | { kind: "document"; target: DocumentTarget; controller: DocumentLinkController }
  | { kind: "demo"; target: DemoTarget; controller: DemoLinkController };
const id = (value: unknown): value is string =>
  typeof value === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);

/** Target scope is frozen for a Create attempt; callers separately review its exact Publication. */
export class LinkDuplicateController {
  private runtime: Runtime | null = null;
  private disposed = false;
  private accessLost = false;

  constructor(
    private readonly projectId: string,
    private readonly context: LinkContext,
    private readonly changed: () => void,
    private readonly request: typeof api = api,
  ) {}

  get snapshot(): LinkDuplicateSnapshot {
    const current = this.runtime;
    if (!current) return { kind: null, target: null, view: null };
    if (current.kind === "document") return {
      kind: current.kind,
      target: structuredClone(current.target),
      view: structuredClone(current.controller.view),
    };
    return {
      kind: current.kind,
      target: structuredClone(current.target),
      view: structuredClone(current.controller.view),
    };
  }

  get blocked(): boolean {
    const phase = this.runtime?.controller.view.phase;
    return phase === "pending" || phase === "unknown";
  }

  get accessDenied(): boolean {
    return this.accessLost;
  }

  private readable(): boolean {
    if (this.disposed || this.accessLost) return false;
    if (this.context.canRead()) return true;
    this.clearAccess();
    return false;
  }

  private clearAccess() {
    this.accessLost = true;
    const previous = this.runtime;
    this.runtime = null;
    previous?.controller.destroy();
    this.changed();
  }

  choose(value: LinkDuplicateTarget): boolean {
    // Check before disposing/rebinding: the concrete controller owns an uncertain UUID.
    if (!this.readable() || this.blocked) return false;
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.getPrototypeOf(value) !== Object.prototype
      || Object.keys(value).length !== 4
      || Object.keys(value).some(key => !["projectId", "contentId", "kind", "publicationId"].includes(key))
      || !id(value.projectId) || value.projectId !== this.projectId
      || !id(value.contentId) || !id(value.publicationId)
      || (value.kind !== "document" && value.kind !== "demo")) return false;
    const previous = this.runtime;
    this.runtime = null;
    previous?.controller.destroy();
    const changed = () => {
      if (!this.readable() || this.runtime?.controller !== controller) return;
      if (controller.view.accessDenied) this.clearAccess();
      else this.changed();
    };
    let controller: DocumentLinkController | DemoLinkController;
    if (value.kind === "document") {
      controller = new DocumentLinkController(value.contentId, this.projectId, this.context, changed, this.request);
      this.runtime = { kind: "document", target: { ...value, kind: "document" }, controller };
    } else {
      controller = new DemoLinkController(value.contentId, this.projectId, this.context, changed, this.request);
      this.runtime = { kind: "demo", target: { ...value, kind: "demo" }, controller };
    }
    this.changed();
    return true;
  }

  async create(proposal: DocumentLinkCreateProposal): Promise<DocumentLinkOperation | DemoLinkOperation | null> {
    if (!this.readable() || !this.runtime || this.blocked
      || !proposal || proposal.publicationId !== this.runtime.target.publicationId) return null;
    const current = this.runtime;
    const result = await current.controller.create(proposal);
    return this.runtime === current && this.readable() ? result : null;
  }

  async check(): Promise<DocumentLinkOperation | DemoLinkOperation | null> {
    if (!this.readable() || !this.runtime) return null;
    const current = this.runtime;
    const result = await current.controller.check();
    return this.runtime === current && this.readable() ? result : null;
  }

  permissionsReviewed() {
    if (this.readable()) this.runtime?.controller.permissionsReviewed();
  }

  contextChanged() {
    if (this.readable()) this.runtime?.controller.contextChanged();
  }

  dismissError() {
    if (this.readable()) this.runtime?.controller.dismissError();
  }

  destroy() {
    this.disposed = true;
    this.runtime?.controller.destroy();
    this.runtime = null;
  }
}
