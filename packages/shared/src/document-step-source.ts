import * as Y from "yjs";
import { decodeDraft } from "./draft";
import { draftId, draftSource, invalidDraft, materializeDraft } from "./draft-validation";

/** Atomically replace a Step source, preserving its native content containers. */
export function editDocumentStepSource(doc: Y.Doc, id: string, value: string | null, origin: object): boolean {
  draftId(id);
  const source = draftSource(value), draft = materializeDraft(doc);
  if (!origin || typeof origin !== "object" || draft.kind !== "document" ||
    !draft.sections.some(section => section.blocks.some(block => block.id === id && block.type === "step"))) return invalidDraft();
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const step = blocks.get(id)!;
  if (step.get("sourceUrl") === source) return false;
  // A valid individual URL can still exceed the aggregate Draft byte bound.
  // Keep retained deleted content even when the live Undo manager pins it in a
  // gc-enabled document. Preflight must not shrink the caller's native bytes.
  const candidate = new Y.Doc({ gc: false });
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    candidate.clientID = doc.clientID;
    const candidates = candidate.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    candidates.get(id)!.set("sourceUrl", source);
    decodeDraft(Y.encodeStateAsUpdate(candidate));
  } finally { candidate.destroy(); }
  doc.transact(() => step.set("sourceUrl", source), origin);
  return true;
}
