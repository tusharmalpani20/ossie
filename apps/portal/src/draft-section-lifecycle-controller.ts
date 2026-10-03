import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { DocumentSectionPlacement } from "@ossie/shared";
import { api } from "./api";
import type { LegacySectionLifecycleHistory as SectionLifecycleHistory } from "./draft-session-history";
import { DraftStructureController } from "./draft-structure-controller";

export type SectionProposal = {
  generation: number;
  action: "create" | "remove" | "restore";
  sectionId: string | null;
  title: string | null;
  placement: DocumentSectionPlacement;
  expectedRevision: number | null;
  expectedOperationId: string | null;
  expectedTitleDigest: string | null;
};
export class DraftSectionLifecycleController extends DraftStructureController<
  SectionProposal,
  SectionLifecycleHistory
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
      "section-operations",
      "Section insertion",
      (proposal, receipt) =>
        receipt.action === proposal.action &&
        (proposal.sectionId === null ||
          receipt.sectionId === proposal.sectionId),
    );
  }
  create(title: string, placement: DocumentSectionPlacement) {
    return this.submit((current) => ({
      generation: this.generationValue,
      action: "create",
      sectionId: null,
      title,
      placement,
      expectedRevision: current.content.revision,
      expectedOperationId: null,
      expectedTitleDigest: null,
    }));
  }
  inverse(
    entry: SectionLifecycleHistory,
    direction: "undo" | "redo",
    latestOwnOperation: string,
  ) {
    return this.submit(() => ({
      generation: this.generationValue,
      action: direction === "undo" ? "remove" : "restore",
      sectionId: entry.sectionId,
      title: null,
      placement: entry.placement,
      expectedRevision: null,
      expectedOperationId: latestOwnOperation,
      expectedTitleDigest: entry.titleDigest,
    }));
  }
}
