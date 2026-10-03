import * as Y from "yjs";
import { DocumentMoveConflict } from "./document-ordering";
/** A retained hidden unit can only release its children through Section Restore. */
export function hiddenDocumentSectionOwner(doc: Y.Doc, blockId: string): string | null {
    const sections = doc.getMap("draft").get("sections");
    if (!(sections instanceof Y.Map))
        return null;
    for (const [id, section] of sections) {
        if (!(section instanceof Y.Map) || section.get("deleted") !== true)
            continue;
        const order = section.get("blockOrder");
        if (order instanceof Y.Array && order.toArray().includes(blockId))
            return id;
    }
    return null;
}
export function assertDocumentBlockReleased(doc: Y.Doc, blockId: string) {
    if (hiddenDocumentSectionOwner(doc, blockId))
        throw new DocumentMoveConflict("Restore the containing Section before restoring this block.");
}
