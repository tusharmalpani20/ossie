import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ulid } from "ulid";
import * as shared from "./index";
import type { DocumentDraft } from "./draft-types";

function read(doc: Y.Doc): DocumentDraft {
  const draft = shared.decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  return draft;
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, shared.buildCaptureDraft("document", "Section order", "", ["Open", "Inspect"].map(instruction => ({
    instruction, altText: "Synthetic image", assetId: ulid(), width: 800, height: 600,
    sourceUrl: "https://example.test/source", click: { x: .5, y: .5 },
  }))).state);
  const first = read(doc).sections[0]!, empty = ulid(), last = ulid();
  const root = doc.getMap<unknown>("draft"), sections = root.get("sections") as Y.Map<Y.Map<unknown>>;
  for (const [id, name] of [[empty, "Empty"], [last, "Notes"]]) {
    const title = new Y.Text(); title.insert(0, name!);
    sections.set(id!, new Y.Map<unknown>([["id", id], ["title", title], ["blockOrder", new Y.Array<string>()]]));
  }
  (root.get("sectionOrder") as Y.Array<string>).push([empty, last]);
  const text = shared.insertDocumentText(doc, {sectionId:last, beforeBlockId:null}, {});
  return {doc, first:first.id, empty, last, text};
}

test("Section moves preserve nested identities, attached blocks and metadata across replicas", () => {
  const {doc, first, empty, last, text} = fixture(), peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  try {
    const original = read(doc), root = doc.getMap("draft"), maps = root.get("sections") as Y.Map<Y.Map<unknown>>;
    const section = maps.get(first), order = section!.get("blockOrder"), body = shared.getDocumentBody(doc,text);
    const result = shared.moveDocumentSection(doc, {sectionId:first, source:shared.documentSectionPlacement(original,first), destination:{previousSectionId:last,nextSectionId:null}}, {});
    expect(result).toEqual({before:{previousSectionId:null,nextSectionId:empty},after:{previousSectionId:last,nextSectionId:null},fromPosition:1,toPosition:3});
    expect(read(doc).sections).toEqual([original.sections[1]!,original.sections[2]!,original.sections[0]!]);
    expect(maps.get(first)).toBe(section); expect(section!.get("blockOrder")).toBe(order);
    expect(shared.getDocumentBody(doc,text)).toBe(body);
    Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc),{}); expect(read(peer)).toEqual(read(doc));
    shared.moveDocumentSection(doc,{sectionId:first,source:result.after,destination:result.before},{});
    expect(read(doc)).toEqual(original);
    shared.moveDocumentSection(doc,{sectionId:empty,source:shared.documentSectionPlacement(read(doc),empty),destination:{previousSectionId:last,nextSectionId:null}},{});
    expect(read(doc).sections.map(s=>s.id)).toEqual([first,last,empty]);
    expect(read(doc).sections[2]!.blocks).toEqual([]);
  } finally {doc.destroy();peer.destroy();}
});

test("peer body changes and child membership remain attached when Section order changes", () => {
  const {doc,first,empty,last,text} = fixture(), peer = new Y.Doc();
  Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc));
  try {
    const vector=Y.encodeStateVector(doc), fragment=shared.getDocumentBody(doc,text);
    const prose=new Y.XmlText();prose.insert(0,"Peer explanation");
    (shared.getDocumentBody(peer,text).get(0) as Y.XmlElement).insert(0,[prose]);
    const moved=shared.moveDocumentSection(doc,{sectionId:last,source:shared.documentSectionPlacement(read(doc),last),destination:{previousSectionId:null,nextSectionId:first}},{});
    const delta=Y.encodeStateAsUpdate(doc,vector);Y.applyUpdate(doc,Y.encodeStateAsUpdate(peer,vector),{});Y.applyUpdate(peer,delta,{});
    expect(read(peer)).toEqual(read(doc));expect(shared.getDocumentBody(doc,text)).toBe(fragment);
    shared.moveDocumentBlock(doc,{blockId:text,source:shared.documentBlockPlacement(read(doc),text),destination:{sectionId:empty,previousBlockId:null,nextBlockId:null}},{});
    shared.moveDocumentSection(doc,{sectionId:last,source:moved.after,destination:moved.before},{});
    expect(read(doc).sections.map(s=>s.id)).toEqual([first,empty,last]);
    expect((read(doc).sections[1]!.blocks[0]! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toEqual({type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"Peer explanation"}]}]});
    expect(shared.getDocumentBody(doc,text)).toBe(fragment);
  } finally {doc.destroy();peer.destroy();}
});

test("stale gaps, missing Sections, self-neighbors, no-ops and malformed proposals reject atomically", () => {
  const {doc,first,empty,last}=fixture();
  try {
    const source=shared.documentSectionPlacement(read(doc),empty), bytes=Y.encodeStateAsUpdate(doc);
    for(const move of [
      {sectionId:empty,source:{...source,previousSectionId:null},destination:{previousSectionId:last,nextSectionId:null}},
      {sectionId:empty,source,destination:{previousSectionId:null,nextSectionId:last}},
      {sectionId:empty,source,destination:{previousSectionId:empty,nextSectionId:last}},
      {sectionId:ulid(),source,destination:{previousSectionId:last,nextSectionId:null}},
      {sectionId:empty,source,destination:{previousSectionId:ulid(),nextSectionId:null}},
      {sectionId:empty,source,destination:source},
    ]) {
      expect(()=>shared.moveDocumentSection(doc,move,{})).toThrow(shared.DocumentMoveConflict);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    for(const move of [null,{sectionId:first,source,destination:{previousSectionId:last}},{sectionId:empty,source,destination:source,extra:true}]) {
      expect(()=>shared.moveDocumentSection(doc,move as never,{})).toThrow();expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    }
    shared.moveDocumentSection(doc,{sectionId:empty,source,destination:{previousSectionId:last,nextSectionId:null}},{});
    const committed=Y.encodeStateAsUpdate(doc);
    expect(()=>shared.moveDocumentSection(doc,{sectionId:empty,source,destination:{previousSectionId:null,nextSectionId:first}},{})).toThrow(shared.DocumentMoveConflict);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(committed);
  } finally {doc.destroy();}
});

test("a single Section has no move target and Demo containers cannot use Document moves", () => {
  for (const kind of ["document", "demo"] as const) {
    const doc = new Y.Doc();Y.applyUpdate(doc,shared.buildBlankDraft(kind,"Single container","").state);
    try {
      const root=doc.getMap("draft"), order=root.get(kind==="document"?"sectionOrder":"chapterOrder") as Y.Array<string>;
      const sectionId=order.get(0), bytes=Y.encodeStateAsUpdate(doc);
      expect(()=>shared.moveDocumentSection(doc,{sectionId,source:{previousSectionId:null,nextSectionId:null},destination:{previousSectionId:null,nextSectionId:null}},{})).toThrow();
      expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    } finally {doc.destroy();}
  }
});
