import * as Y from "yjs";
import { ulid } from "ulid";
import { DRAFT_MAX_ACTIONS, draftId, invalidDraft } from "./draft-validation";

export type DocumentTextAnchor = { sectionId: string; beforeBlockId: string | null };
function documentRoot(doc: Y.Doc) {
  const root = doc.getMap<unknown>("draft");
  if (root.get("kind") !== "document") return invalidDraft();
  const blocks = root.get("blocks"), sections = root.get("sections"), sectionOrder = root.get("sectionOrder");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map) || !(sectionOrder instanceof Y.Array)) return invalidDraft();
  return { blocks, sections, sectionOrder };
}
/** Retrieve the nested shared fragment; callers bind it directly instead of replacing it. */
export function getDocumentBody(doc: Y.Doc, blockId: string): Y.XmlFragment {
  const { blocks } = documentRoot(doc);
  const block = blocks.get(draftId(blockId));
  if (!(block instanceof Y.Map) || block.get("id") !== blockId || block.get("deleted") === true || !["step", "text", "tip", "alert"].includes(block.get("type") as string)) return invalidDraft();
  const body = block.get("body");
  if (!(body instanceof Y.XmlFragment) || body instanceof Y.XmlElement) return invalidDraft();
  return body;
}
/** Insert exactly at the supplied section/adjacent-block anchor, including the first block. */
export function insertDocumentText(doc: Y.Doc, anchor: DocumentTextAnchor, origin: object): string {
  if (!anchor || typeof anchor !== "object" || Object.keys(anchor).length !== 2 || Object.keys(anchor).some(key => !["sectionId", "beforeBlockId"].includes(key)) || !origin || typeof origin !== "object") return invalidDraft();
  const { blocks, sections, sectionOrder } = documentRoot(doc);
  const sectionId = draftId(anchor.sectionId);
  if (sectionOrder.toArray().filter(id => id === sectionId).length !== 1) return invalidDraft();
  const section = sections.get(sectionId);
  if (!(section instanceof Y.Map) || section.get("id") !== sectionId) return invalidDraft();
  const order = section.get("blockOrder");
  if (!(order instanceof Y.Array) || blocks.size >= DRAFT_MAX_ACTIONS || order.length >= DRAFT_MAX_ACTIONS) return invalidDraft();
  const ids = order.toArray().map(draftId);
  if (new Set(ids).size !== ids.length || ids.some(id => !blocks.has(id))) return invalidDraft();
  const beforeId = anchor.beforeBlockId === null ? null : draftId(anchor.beforeBlockId);
  const index = beforeId === null ? ids.length : ids.indexOf(beforeId);
  if (index < 0) return invalidDraft();
  let id = ulid();
  while (blocks.has(id) || sections.has(id)) id = ulid();
  doc.transact(() => {
    const body = new Y.XmlFragment(); body.insert(0, [new Y.XmlElement("paragraph")]);
    blocks.set(id, new Y.Map<unknown>([["id", id], ["type", "text"], ["body", body]]));
    order.insert(index, [id]);
  }, origin);
  return id;
}
