import * as Y from "yjs";
import {
  buildBlankDraft,
  decodeDraft,
  insertDocumentText,
  type DocumentDraft,
} from "@ossie/shared";
export function readSections(doc: Y.Doc): DocumentDraft {
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  return draft;
}
export function sectionFixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const root = doc.getMap<unknown>("draft");
  const sections = root.get("sections") as Y.Map<unknown>;
  const order = root.get("sectionOrder") as Y.Array<string>;
  // Fixture construction only: the shipped UI cannot create Sections.
  for (const name of ["Review", "Empty notes"]) {
    const id =
        name === "Review"
          ? "01M3X3NM5C9DJBRBKTF617EBHP"
          : "01M3X3NM5C9DJBRBKTF617EBHQ",
      title = new Y.Text();
    title.insert(0, name);
    sections.set(
      id,
      new Y.Map<unknown>([
        ["id", id],
        ["title", title],
        ["blockOrder", new Y.Array<string>()],
      ]),
    );
    order.push([id]);
  }
  const first = readSections(doc).sections[0]!.id;
  const block = insertDocumentText(
    doc,
    { sectionId: first, beforeBlockId: null },
    {},
  );
  return {
    doc,
    ids: readSections(doc).sections.map((section) => section.id),
    block,
  };
}
