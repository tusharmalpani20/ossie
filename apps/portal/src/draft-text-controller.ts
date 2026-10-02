import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { DocumentBlockPlacement } from "@ossie/shared";
import { api } from "./api";
import type { TextHistory } from "./draft-session-history";
import { DraftStructureController } from "./draft-structure-controller";

export type TextProposal = {
  generation: number;
  action: "create" | "remove" | "restore";
  blockId: string | null;
  placement: DocumentBlockPlacement;
  expectedRevision: number | null;
  expectedOperationId: string | null;
  expectedBodyDigest: string | null;
};
export class DraftTextController extends DraftStructureController<
  TextProposal,
  TextHistory
> {
  constructor(
    contentId: string,
    private readonly generationValue: number,
    doc: Y.Doc,
    provider: HocuspocusProvider,
    changed: () => void,
    authority: () => Promise<void>,
    allowed: () => boolean,
    request: typeof api = api,
  ) {
    super(
      contentId,
      generationValue,
      doc,
      provider,
      changed,
      authority,
      allowed,
      request,
      "text-operations",
      "Text operation",
      (proposal, receipt) =>
        receipt.action === proposal.action &&
        (proposal.blockId === null || receipt.blockId === proposal.blockId),
    );
  }
  create(placement: DocumentBlockPlacement) {
    return this.submit((current) => ({
      generation: this.generationValue,
      action: "create",
      blockId: null,
      placement,
      expectedRevision: current.content.revision,
      expectedOperationId: null,
      expectedBodyDigest: null,
    }));
  }
  inverse(
    entry: TextHistory,
    direction: "undo" | "redo",
    latestOwnOperation: string,
  ) {
    return this.submit(() => ({
      generation: this.generationValue,
      action: direction === "undo" ? "remove" : "restore",
      blockId: entry.blockId,
      placement: entry.placement,
      expectedRevision: null,
      expectedOperationId: latestOwnOperation,
      expectedBodyDigest: entry.bodyDigest,
    }));
  }
}
