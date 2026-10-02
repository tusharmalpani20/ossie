import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { DocumentBlockMove } from "@ossie/shared";
import { api } from "./api";
import type { MoveHistory } from "./draft-session-history";
import {
  DraftStructureController,
  type StructureView,
} from "./draft-structure-controller";

type Proposal = {
  generation: number;
  move: DocumentBlockMove;
  expectedRevision: number | null;
  expectedMoveOperationId: string | null;
};
export type MoveView = StructureView;
export class DraftMoveController extends DraftStructureController<
  Proposal,
  MoveHistory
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
      "move-operations",
      "move",
      (proposal, receipt) => receipt.blockId === proposal.move.blockId,
    );
  }
  move(move: DocumentBlockMove, expectedMoveOperationId: string | null = null) {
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
