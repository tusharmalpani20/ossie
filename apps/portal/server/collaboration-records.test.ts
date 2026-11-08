import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, buildCaptureDraft, createId, createDocumentSection, removeDocumentSection, createDocumentText, removeDocumentText, insertDocumentText, getDocumentBody } from "@ossie/shared";
import { collaborationScratch } from "./collaboration-store";
import { assertRawDraftRecords } from "./collaboration-records";
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state); const root = doc.getMap("draft"), first = (root.get("sectionOrder") as Y.Array<string>).get(0), sectionId = createId(), textId = createId(), sectionGap = { previousSectionId: first, nextSectionId: null }, textGap = { sectionId: first, previousBlockId: null, nextBlockId: null }; createDocumentSection(doc, sectionId, "Notes", sectionGap, {}); removeDocumentSection(doc, sectionId, sectionGap, {}); createDocumentText(doc, textId, textGap, {}); removeDocumentText(doc, textId, textGap, {}); return { doc, first, sectionId, textId }; }
function emptyMarkdownBody() { const body = new Y.XmlFragment(); body.insert(0, [new Y.XmlElement("markdown")]); return body; }
function text(value: string) { const label = new Y.Text(); label.insert(0, value); return label; }
test("value-identical Section node replacement rejects instead of silently severing retained history", () => {
  for (const field of ["map", "title", "blockOrder"]) {
    const { doc, sectionId } = fixture();
    try {
      const before = collaborationScratch(Y.encodeStateAsUpdate(doc)), sections = doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>, section = sections.get(sectionId)!;
      if (field === "map")
        sections.set(sectionId, new Y.Map<unknown>([["id", sectionId], ["title", text("Notes")], ["blockOrder", new Y.Array<string>()], ["deleted", true]]));
      else
        section.set(field, field === "title" ? text("Notes") : new Y.Array<string>());
      const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.sections).toEqual(before.sections);
      expect(after.draft).toEqual(before.draft);
      expect(() => assertRawDraftRecords(before, after)).toThrow("unsupported structure");
    }
    finally {
      doc.destroy();
    }
  }
});
test("value-identical managed Text map/fragment replacement rejects for retained bodies", () => {
  for (const field of ["map", "body"]) {
    const { doc, textId } = fixture();
    try {
      const before = collaborationScratch(Y.encodeStateAsUpdate(doc)), blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, block = blocks.get(textId)!;
      if (field === "map")
        blocks.set(textId, new Y.Map<unknown>([["id", textId], ["type", "text"], ["body", emptyMarkdownBody()], ["deleted", true]]));
      else
        block.set("body", emptyMarkdownBody());
      const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.texts).toEqual(before.texts);
      expect(after.draft).toEqual(before.draft);
      expect(() => assertRawDraftRecords(before, after)).toThrow("unsupported structure");
    }
    finally {
      doc.destroy();
    }
  }
});
test("scratch clones and legitimate labels/nested bodies/legacy Text changes preserve integrated identities", () => {
  const { doc, first } = fixture(), clone = new Y.Doc();
  try {
    const before = collaborationScratch(Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(clone, before.state);
    expect(() => assertRawDraftRecords(before, collaborationScratch(Y.encodeStateAsUpdate(clone)))).not.toThrow();
    const section = (clone.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(first)!, title = section.get("title") as Y.Text;
    title.insert(0, "Active ");
    const id = insertDocumentText(clone, { sectionId: first, beforeBlockId: null }, {}), prose = new Y.XmlText();
    prose.insert(0, "Native prose");
    (getDocumentBody(clone, id).get(0) as Y.XmlElement).insert(0, [prose]);
    const added = collaborationScratch(Y.encodeStateAsUpdate(clone));
    expect(() => assertRawDraftRecords(before, added)).not.toThrow();
    prose.insert(0, "More ");
    const edited = collaborationScratch(Y.encodeStateAsUpdate(clone));
    expect(() => assertRawDraftRecords(added, edited)).not.toThrow();
    (section.get("blockOrder") as Y.Array<string>).delete(0, 1);
    (clone.getMap("draft").get("blocks") as Y.Map<unknown>).delete(id);
    expect(() => assertRawDraftRecords(edited, collaborationScratch(Y.encodeStateAsUpdate(clone)))).not.toThrow();
  }
  finally {
    doc.destroy();
    clone.destroy();
  }
});
test("captured Step value-identical map/body replacement rejects", () => {
  for (const field of ["map", "body"]) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Step", altText: "Image", sourceUrl: null, click: { x: .5, y: .5 } }]).state);
      const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, [id, block] = [...blocks][0]!, before = collaborationScratch(Y.encodeStateAsUpdate(doc));
      if (field === "body")
        block.set("body", emptyMarkdownBody());
      else
        blocks.set(id, new Y.Map<unknown>([["id", id], ["type", "step"], ["title", text("Step")], ["body", emptyMarkdownBody()], ["sourceUrl", null], ["assetId", block.get("assetId")], ["altText", text("Image")], ["annotations", new Y.Array()]]));
      const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.draft).toEqual(before.draft);
      expect(() => assertRawDraftRecords(before, after)).toThrow("unsupported structure");
    }
    finally {
      doc.destroy();
    }
  }
});
test("raw identical screenshot labels/annotation array/items cannot replace retained identity", () => {
  for (const field of ["title", "altText", "annotations", "item"]) {
    const doc=new Y.Doc();
    Y.applyUpdate(doc,buildCaptureDraft("document","Guide","",[{assetId:createId(),width:800,height:600,instruction:"Step",altText:"Image",sourceUrl:null,click:{x:.5,y:.5}}]).state);
    const block=[...(doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).values()][0]!;
    const annotations=block.get("annotations") as Y.Array<unknown>;
    const mark={id:createId(),type:"highlight",x:0,y:0,width:1,height:1,label:"Target"};annotations.insert(0,[mark]);
    const before=collaborationScratch(Y.encodeStateAsUpdate(doc));
    if(field==="item"){annotations.delete(0,1);annotations.insert(0,[{...mark}]);}
    else if(field==="annotations"){const next=new Y.Array();next.insert(0,[{...mark}]);block.set(field,next);}
    else block.set(field,text(field==="title"?"Step":"Image"));
    const after=collaborationScratch(Y.encodeStateAsUpdate(doc));expect(after.draft).toEqual(before.draft);
    expect(()=>assertRawDraftRecords(before,after)).toThrow("unsupported structure");doc.destroy();
  }
});
