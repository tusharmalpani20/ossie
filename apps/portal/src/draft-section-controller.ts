import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { DocumentSectionMove } from "@ossie/shared";
import { api } from "./api";
import type { SectionMoveHistory } from "./draft-session-history";
import { DraftStructureController } from "./draft-structure-controller";

export type SectionMoveProposal = {
  generation: number;
  move: DocumentSectionMove;
  expectedRevision: number | null;
  expectedMoveOperationId: string | null;
};
export class DraftSectionController extends DraftStructureController<
  SectionMoveProposal,
  SectionMoveHistory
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
      "section-move-operations",
      "Section move",
      (proposal, receipt) => receipt.sectionId === proposal.move.sectionId,
    );
  }
  move(
    move: DocumentSectionMove,
    expectedMoveOperationId: string | null = null,
  ) {
    return this.submit((current) => ({
      generation: this.generationValue,
      move,
      expectedRevision: expectedMoveOperationId
        ? null
        : current.content.revision,
      expectedMoveOperationId,
    }));
  }
}
