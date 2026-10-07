import type {DemoOverlay} from "./draft-types";
function requireGuide(overlay:DemoOverlay){if(overlay.type!=="guide")throw Error("Expected captured Guide");return overlay;}
import { expect, test } from "bun:test";
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from "./draft";
import { ulid } from "ulid";
test("blank typed Drafts have real empty containers and round-trip authoritative Yjs bytes", () => {
  const document = buildBlankDraft("document", "A workflow", "Summary");
  expect(document.canonical).toMatchObject({ schemaVersion: 1, kind: "document", title: "A workflow", summary: "Summary", locale: "en", cover: null, icon: null, tags: [], sections: [{ title: "Workflow", blocks: [] }] });
  expect(decodeDraft(document.state)).toEqual(document.canonical);
  const demo = buildBlankDraft("demo", "A demo", "");
  expect(demo.canonical).toMatchObject({ kind: "demo", cover: null, chapters: [{ title: "Workflow", screens: [] }] });
  expect(decodeDraft(demo.state)).toEqual(demo.canonical);
});
test("capture maps real Step or Screen structure in reviewed order using intrinsic dimensions", () => {
  const inputs = [
    { assetId: ulid(), width: 800, height: 600, instruction: "Open settings", altText: "Settings button on a purple page", sourceUrl: "https://example.test/settings", click: { x: 0.25, y: 0.75 } },
    { assetId: ulid(), width: 1200, height: 400, instruction: "Save", altText: "Save confirmation", sourceUrl: null, click: { x: 1, y: 0 } },
  ];
  const document = buildCaptureDraft("document", "Guide", "", inputs).canonical;
  expect(document.kind).toBe("document");
  if (document.kind !== "document") throw new Error("Expected Document");
  expect(document.sections[0]!.blocks.map(block => block.type === "step" ? block.assetId : null)).toEqual(inputs.map(input => input.assetId));
  expect(document.sections[0]!.blocks[0]).toMatchObject({ type: "step", title: "Open settings", altText: inputs[0]!.altText, sourceUrl: inputs[0]!.sourceUrl, body: { type: "doc", content: [{ type: "paragraph", content: [] }] }, annotations: [] });
  const result = buildCaptureDraft("demo", "Demo", "", inputs);
  expect(decodeDraft(result.state)).toEqual(result.canonical);
  if (result.canonical.kind !== "demo") throw new Error("Expected Demo");
  expect(result.canonical.chapters[0]!.screens[0]).toMatchObject({ altText: inputs[0]!.altText, width: 800, height: 600, fit: "contain", overlays: [{ type: "guide", accessibleText: "Open settings", point: { x: 0.25, y: 0.75 }, destination: { type: "next" } }] });
  expect(requireGuide(result.canonical.chapters[0]!.screens[1]!.overlays[0]!).destination).toEqual({ type: "finish" });
});

import * as Y from "yjs";
import { DraftValidationError, DRAFT_MAX_STATE_BYTES } from "./draft";
const captureInputs = () => [
  { assetId: ulid(), width: 800, height: 600, instruction: "First", altText: "First screen", sourceUrl: null, click: { x: 0, y: 1 } },
  { assetId: ulid(), width: 1200, height: 400, instruction: "Second", altText: "Second screen", sourceUrl: null, click: { x: 1, y: 0 } },
];
test('capture bootstrap validates supplied Document marks and keeps ordered native annotation containers',()=>{
 const marks=[{id:ulid(),type:'box' as const,x:0,y:0,width:1,height:1,label:'  Full source 🐙  '}];
 const inputs=captureInputs().map(action=>({...action,annotations:marks}));
 const result=buildCaptureDraft('document','Annotations','',inputs),doc=load(result.state);
 try{
  const blocks=doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
  const arrays=[...blocks.values()].map(block=>block.get('annotations'));
  expect(arrays.every(array=>array instanceof Y.Array)).toBe(true);expect(arrays[0]).not.toBe(arrays[1]);
  marks[0]!.label='Changed after bootstrap';
  const canonical=decodeDraft(result.state);if(canonical.kind!=='document')throw Error('Expected Document');
  expect(canonical.sections[0]!.blocks).toHaveLength(2);
  for(const block of canonical.sections[0]!.blocks){
   expect(block).toMatchObject({annotations:[{...marks[0]!,label:'  Full source 🐙  '}]});
  }
  for(const annotations of [undefined,null,[{...marks[0]!,width:0}],[{...marks[0]!,x:.5}],[marks[0],marks[0]]]){
   expect(()=>buildCaptureDraft('document','Invalid','',[{...captureInputs()[0]!,annotations} as never])).toThrow(DraftValidationError);
  }
  expect(()=>buildCaptureDraft('demo','Invalid','',inputs)).toThrow(DraftValidationError);
  expect(()=>buildCaptureDraft('demo','Invalid','',[{...captureInputs()[0]!,annotations:[]}])).toThrow(DraftValidationError);
 }finally{doc.destroy();}
});
function load(state: Uint8Array) { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; }
function record(root: Y.Map<unknown>, name: string, id?: string): Y.Map<unknown> {
  const records = root.get(name) as Y.Map<unknown>;
  return records.get(id ?? [...records.keys()][0]!) as Y.Map<unknown>;
}
function malformed(kind: "document" | "demo", change: (root: Y.Map<unknown>, doc: Y.Doc) => void) {
  const doc = load(buildCaptureDraft(kind, "Guide", "", captureInputs()).state);
  try { change(doc.getMap("draft"), doc); expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow(DraftValidationError); }
  finally { doc.destroy(); }
}
test("independent label editing and ID-order movement merge without re-integrating shared nodes", () => {
  const initial = buildCaptureDraft("document", "Concurrent", "", captureInputs());
  if (initial.canonical.kind !== "document") throw new Error("Expected Document");
  const firstId = initial.canonical.sections[0]!.blocks[0]!.id;
  const secondId = initial.canonical.sections[0]!.blocks[1]!.id;
  const left = load(initial.state), right = load(initial.state);
  try {
    const editedNode = record(left.getMap("draft"), "blocks", firstId);
    (editedNode.get("title") as Y.Text).insert(5, " edited");
    const section = record(right.getMap("draft"), "sections");
    const blockOrder = section.get("blockOrder") as Y.Array<string>;
    right.transact(() => { blockOrder.delete(0, 1); blockOrder.insert(1, [firstId]); });
    const leftState = Y.encodeStateAsUpdate(left), rightState = Y.encodeStateAsUpdate(right);
    Y.applyUpdate(left, rightState); Y.applyUpdate(right, leftState);
    const merged = decodeDraft(Y.encodeStateAsUpdate(left));
    expect(merged).toEqual(decodeDraft(Y.encodeStateAsUpdate(right)));
    if (merged.kind !== "document") throw new Error("Expected Document");
    expect(merged.sections[0]!.blocks.map(block => block.id)).toEqual([secondId, firstId]);
    const mergedStep = merged.sections[0]!.blocks[1]!;
    expect(mergedStep.type === "step" && mergedStep.title).toBe("First edited");
    // The map record and XML body stay integrated once at their durable identity.
    expect(record(left.getMap("draft"), "blocks", firstId)).toBe(editedNode);
    expect((merged.sections[0]!.blocks[1]! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toEqual({ type: "doc", content: [{ type: "paragraph", content: [] }] });
    Y.applyUpdate(left, rightState);
    expect(decodeDraft(Y.encodeStateAsUpdate(left))).toEqual(merged);
  } finally { left.destroy(); right.destroy(); }
});

test("materialization rejects foreign/orphan/duplicate identities and mismatched record types", () => {
  malformed("document", root => { record(root, "sections").get("blockOrder") instanceof Y.Array && (record(root, "sections").get("blockOrder") as Y.Array<string>).push([ulid()]); });
  malformed("document", root => { const order = record(root, "sections").get("blockOrder") as Y.Array<string>; order.push([order.get(0)]); });
  malformed("document", root => { const order = record(root, "sections").get("blockOrder") as Y.Array<string>; order.delete(0, 1); });
  malformed("document", root => { record(root, "blocks").set("id", ulid()); });
  malformed("document", root => { record(root, "blocks").set("assetId", "not-an-id"); });
  malformed("document", root => { record(root, "blocks").set("type", "unvalidated-html"); });
  malformed("document", root => { record(root, "sections").set("blockOrder", [ulid()]); });
  malformed("document", root => { const blocks = root.get("blocks") as Y.Map<unknown>; blocks.set("INVALID", new Y.Map()); });
});

test("unexpected roots, rich-text/label data and unsupported fields cannot bypass the typed schema", () => {
  malformed("document", (_root, doc) => { doc.getMap("secret").set("cookies", "forbidden"); });
  malformed("document", root => { root.set("hidden", "not part of projection"); });
  malformed("document", root => { root.set("schemaVersion", 999); });
  malformed("document", root => { root.set("kind", "generic"); });
  malformed("document", root => { root.set("title", "plain JSON is not shared text"); });
  malformed("document", root => { (root.get("title") as Y.Text).format(0, 2, { script: "forbidden" }); });
  malformed("document", root => { record(root, "blocks").set("instruction", "unexpected field"); });
  malformed("document", root => { const paragraph = (record(root, "blocks").get("body") as Y.XmlFragment).get(0) as Y.XmlElement; paragraph.setAttribute("onclick", "forbidden"); });
  malformed("document", root => { const paragraph = (record(root, "blocks").get("body") as Y.XmlFragment).get(0) as Y.XmlElement; const content = new Y.XmlText(); content.insert(0, "body with unsupported mark", { script: {} }); paragraph.insert(0, [content]); });
  malformed("document", root => { record(root, "blocks").set("sourceUrl", "https://user:secret@example.test/path?private=1#hidden"); });
});

test("Demo materialization rejects invalid intrinsic geometry, hotspot coordinates and navigation", () => {
  malformed("demo", root => { record(root, "screens").set("width", 0); });
  malformed("demo", root => { record(root, "screens").set("height", 12.5); });
  malformed("demo", root => { record(root, "screens").set("fit", "stretch"); });
  malformed("demo", root => { (record(root, "overlays").get("point") as Y.Map<unknown>).set("x", Infinity); });
  malformed("demo", root => { (record(root, "overlays").get("point") as Y.Map<unknown>).set("y", -0.1); });
  malformed("demo", root => { (record(root, "overlays").get("point") as Y.Map<unknown>).set("width", 0.5); });
  malformed("demo", root => { record(root, "overlays").set("trigger", "timer"); });
  malformed("demo", root => { (record(root, "overlays").get("destination") as Y.Map<unknown>).set("type", "javascript"); });
  malformed("demo", root => { record(root, "screens").set("altText", new Y.Text()); });

});

test("bootstrap rejects excess actions, invalid privacy/text fields and oversized encoded state", () => {
  const input = captureInputs()[0]!;
  expect(() => buildCaptureDraft("document", "Guide", "", [])).toThrow(DraftValidationError);
  expect(() => buildCaptureDraft("document", "Guide", "", Array.from({ length: 201 }, () => input))).toThrow(DraftValidationError);
  for (const change of [
    { instruction: " " }, { altText: "" }, { instruction: "x".repeat(1001) }, { altText: "x\0y" },
    { assetId: "INVALID" }, { sourceUrl: "file:///private" }, { sourceUrl: "https://example.test/?secret=1" },
    { sourceUrl: "https://secret@example.test/" }, { sourceUrl: "https://example.test/#hidden" },
    { click: { x: NaN, y: 0 } }, { width: 32769 }, { password: "not allowed" },
  ]) expect(() => buildCaptureDraft("demo", "Guide", "", [{ ...input, ...change }])).toThrow(DraftValidationError);
  expect(() => buildBlankDraft("document", " ", "")).toThrow(DraftValidationError);
  expect(() => buildBlankDraft("document", "x".repeat(256), "")).toThrow(DraftValidationError);
  expect(() => buildBlankDraft("document", "Title", "x".repeat(2001))).toThrow(DraftValidationError);
  expect(() => decodeDraft(new Uint8Array(DRAFT_MAX_STATE_BYTES + 1))).toThrow(DraftValidationError);
  expect(() => decodeDraft(new Uint8Array([255]))).toThrow(DraftValidationError);
  const maximum = buildCaptureDraft("document", "Maximum", "", Array.from({ length: 200 }, () => input));
  expect(maximum.canonical.kind === "document" && maximum.canonical.sections[0]!.blocks.length).toBe(200);
});

test("Document null screenshot round-trips without changing legacy projection or nested alt history", () => {
  const initial = buildCaptureDraft("document", "Guide", "", captureInputs());
  const doc = load(initial.state);
  try {
    expect(JSON.stringify(decodeDraft(initial.state))).toBe(JSON.stringify(initial.canonical));
    const block = record(doc.getMap("draft"), "blocks");
    const alt = block.get("altText") as Y.Text;
    block.set("assetId", null);
    const removed = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(removed.kind === "document" && removed.sections[0]!.blocks[0]).toMatchObject({ assetId: null, annotations: [], altText: "First screen" });
    expect(block.get("altText")).toBe(alt);
    alt.delete(0, alt.length);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
  } finally { doc.destroy(); }
});

test("null screenshot cannot retain marks, Crop, Decorative or occur on a Demo Screen", () => {
  for (const field of ["decorative", "crop", "annotations"] as const) malformed("document", root => {
    const block = record(root, "blocks"); block.set("assetId", null);
    if (field === "decorative") block.set(field, true);
    else if (field === "crop") block.set(field, { x: 0, y: 0, width: 1, height: 1 });
    else (block.get(field) as Y.Array<unknown>).push([{ id: ulid(), type: "highlight", x: 0, y: 0, width: 1, height: 1, label: "Important" }]);
  });
  malformed("demo", root => record(root, "screens").set("assetId", null));
});

test("native alt Undo keeps its original Y.Text after a server-origin screenshot removal", () => {
  const initial=buildCaptureDraft("document","Guide","",captureInputs()), doc=load(initial.state);
  const block=record(doc.getMap("draft"),"blocks"),alt=block.get("altText") as Y.Text;
  const origin={},undo=new Y.UndoManager(doc.getMap("draft"),{trackedOrigins:new Set([origin])});
  try {
    doc.transact(()=>alt.insert(alt.length," edited"),origin);
    doc.transact(()=>block.set("assetId",null),{});
    undo.undo();
    expect(alt.toString()).toBe("First screen");
    expect(block.get("altText")).toBe(alt);
    expect(block.get("assetId")).toBeNull();
    expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
    undo.redo();expect(alt.toString()).toBe("First screen edited");
  } finally {undo.destroy();doc.destroy();}
});
