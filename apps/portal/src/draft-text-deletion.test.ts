import { legacyParagraph } from './test-legacy-body';
import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createId, createDocumentText, removeDocumentText, restoreDocumentText, documentTextRecords, decodeDraft, type DraftBody } from "@ossie/shared";
import { DraftTextController } from "./draft-text-controller";
import { api, ApiError } from "./api";

async function digest(body: DraftBody) {
  return Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(body)))).toString("hex");
}
function fixture(populated: boolean) {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const first = decodeDraft(Y.encodeStateAsUpdate(doc)); if (first.kind !== "document") throw new Error();
  const placement = { sectionId: first.sections[0]!.id, previousBlockId: null, nextBlockId: null }, blockId = createId();
  createDocumentText(doc, blockId, placement, {});
  if (populated) {
    const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(blockId)!;
    const text = new Y.XmlText(); text.insert(0, "Review the source checklist", { bold: {} });
    legacyParagraph(block.get("body") as Y.XmlFragment).insert(0, [text]);
  }
  const content = { id: createId(), projectId: createId(), kind: "document" as const, generation: 1, revision: 3 };
  const body = documentTextRecords(doc)[0]!.body;
  const current = () => ({ content, draft: decodeDraft(Y.encodeStateAsUpdate(doc)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"), operation: null });
  async function outcome(id: string, action: "delete" | "restore" = "delete", sourceOperationId: string | null = null, generation = 1) {
    const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    try {
      removeDocumentText(copy, blockId, placement, {});
      if (action === "restore") restoreDocumentText(copy, blockId, placement, {});
      return { content: { ...content, generation, revision: 4 }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: { operationId: id, action, blockId, placement, bodyDigest: await digest(body), sourceOperationId, generation: 1, revision: 4 } };
    } finally { copy.destroy(); }
  }
  const provider = { unsyncedChanges: 0, flushPendingUpdates() {} } as HocuspocusProvider;
  const controller = (request: typeof api, older = () => {}) => new DraftTextController(content.id, 1, doc, provider, () => {}, async () => {}, () => true, request, () => {}, () => true, older);
  return { doc, content, blockId, body, placement, current, outcome, controller };
}
async function until(check: () => boolean) { for (let i = 0; i < 100 && !check(); i++) await Bun.sleep(1); expect(check()).toBe(true); }

test("Text deletion freezes copied rich or empty body and the reviewed revision through one-POST one-GET recovery", async () => {
  for (const populated of [false, true]) {
    const f = fixture(populated); let id = "", posts = 0, gets = 0, submitted: unknown;
    const request = (async (path: string, proposal?: unknown) => {
      if (path.endsWith(f.content.id)) return { ...f.current(), content: { ...f.content, revision: 5 } };
      if (proposal) { posts++; submitted = proposal; id = path.split("/").at(-1)!; throw new ApiError("Lost response"); }
      gets++; return f.outcome(id);
    }) as typeof api;
    const c = f.controller(request), bytes = Y.encodeStateAsUpdate(f.doc), callerBody = structuredClone(f.body);
    try {
      const pending = c.delete(f.blockId, f.placement, 3, callerBody);
      callerBody.content = [];
      await until(() => c.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
      await c.check(); expect((await pending).action).toBe("delete");
      expect(submitted).toEqual({ generation: 1, action: "delete", blockId: f.blockId, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
      expect(posts).toBe(1); expect(gets).toBe(1);
      expect(documentTextRecords(f.doc)[0]).toMatchObject({ managed: true, deleted: true, body: f.body });
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test("Text unknown confirmed absence stops for fresh review without reposting", async () => {
  const f = fixture(true); let posts = 0;
  const c = f.controller((async (path: string, proposal?: unknown) => { if(path.endsWith(f.content.id)) return f.current(); if(proposal){posts++;throw new ApiError("Lost response");} return f.current(); }) as typeof api);
  const pending = c.delete(f.blockId, f.placement, 3, f.body).catch(reason => reason);
  try { await until(() => c.view.unknown); await c.check(); expect(await pending).toBeInstanceOf(Error); expect(posts).toBe(1); expect(c.view).toMatchObject({unknown:false,conflict:true}); }
  finally { c.destroy(); f.doc.destroy(); }
});

test("malformed Text deletion receipts never merge retained state", async () => {
  for (const defect of ["digest", "source", "extra", "gap", "revision", "visible"] as const) {
    const f = fixture(true), before = Y.encodeStateAsUpdate(f.doc);
    const c = f.controller((async (path: string) => {
      if(path.endsWith(f.content.id)) return f.current(); const value=await f.outcome(path.split("/").at(-1)!);
      if(defect==="digest")value.operation.bodyDigest="0".repeat(64);
      if(defect==="source")Object.assign(value.operation,{sourceOperationId:crypto.randomUUID()});
      if(defect==="extra")Object.assign(value.operation,{privateBody:"unexpected"});
      if(defect==="gap")Object.assign(value.operation,{placement:{...f.placement,nextBlockId:createId()}});
      if(defect==="revision")value.operation.revision=7;
      if(defect==="visible")value.stateBase64=f.current().stateBase64;
      return value;
    }) as typeof api);
    const pending=c.delete(f.blockId,f.placement,3,f.body).catch(reason=>reason);
    try{await until(()=>c.view.unknown);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);}
    finally{c.destroy();await pending;f.doc.destroy();}
  }
});

test("Text deletion Undo restores using immutable source and preserves original direction", async () => {
  const f=fixture(true), source=crypto.randomUUID(); let submitted:unknown;
  const c=f.controller((async(path:string,proposal?:unknown)=>{if(path.endsWith(f.content.id))return f.current();submitted=proposal;throw new ApiError("Guarded test rejection",409);}) as typeof api);
  try{ const receipt=await c.inverse({operationId:source,sourceOperationId:source,action:"delete",blockId:f.blockId,placement:f.placement,bodyDigest:await digest(f.body),generation:1,revision:3},"undo",source).catch(()=>null);
    expect(receipt).toBeNull(); expect(submitted).toMatchObject({action:"restore",sourceOperationId:source,expectedOperationId:source,expectedRevision:null});
  }finally{c.destroy();f.doc.destroy();}
});

test("an old-generation Text receipt fences the room before awaited digest and never enters actor history", async () => {
  const f=fixture(true), before=Y.encodeStateAsUpdate(f.doc); let fenced=false, release=()=>{}, reading=false;
  const authority=()=>{reading=true;return new Promise<void>(resolve=>{release=resolve;});};
  const c=new DraftTextController(f.content.id,1,f.doc,{unsyncedChanges:0,flushPendingUpdates(){}} as HocuspocusProvider,()=>{},authority,()=>true,
    (async(path:string)=>path.endsWith(f.content.id)?f.current():f.outcome(path.split("/").at(-1)!,"delete",null,2)) as typeof api,()=>{},()=>true,()=>{fenced=true;});
  const pending=c.delete(f.blockId,f.placement,3,f.body).catch(reason=>reason);
  try{await until(()=>reading);expect(fenced).toBe(true);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);release();expect((await pending).message).toContain("confirmed in an earlier Draft");expect(c.view.unknown).toBe(false);}
  finally{release();c.destroy();f.doc.destroy();}
});

test("Text history keeps original deletion orientation through real retained-fragment Undo Redo", async()=>{
  const {ActorDraftUndo}=await import("@ossie/shared");const {DraftSessionHistory}=await import("./draft-session-history");
  const f=fixture(true),actor=new ActorDraftUndo(f.doc),history=new DraftSessionHistory(actor,()=>{}),source=crypto.randomUUID();
  const map=(f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.blockId)!,fragment=map.get("body");
  const entry={operationId:source,sourceOperationId:null,action:"delete" as const,blockId:f.blockId,placement:f.placement,bodyDigest:await digest(f.body),generation:1,revision:4};
  removeDocumentText(f.doc,f.blockId,f.placement,{});history.confirmText(entry);
  const move=async()=>{throw new Error("Unexpected move");};let latest=source;
  const inverse=async(saved:Parameters<DraftTextController["inverse"]>[0],direction:"undo"|"redo",guard:string)=>{
    expect(saved.action).toBe("delete");expect(saved.sourceOperationId).toBe(source);expect(guard).toBe(latest);
    if(direction==="undo")restoreDocumentText(f.doc,f.blockId,f.placement,{});else removeDocumentText(f.doc,f.blockId,f.placement,{});
    latest=crypto.randomUUID();return {...saved,sourceOperationId:source,action:direction==="undo"?"restore" as const:"remove" as const,operationId:latest,revision:5};
  };
  try{await history.run("undo",move,inverse);expect(map.get("body")).toBe(fragment);await history.run("redo",move,inverse);await history.run("undo",move,inverse);expect(map.get("body")).toBe(fragment);expect(documentTextRecords(f.doc)[0]!.body).toEqual(f.body);}
  finally{history.destroy();actor.destroy();f.doc.destroy();}
});

test("Text known newer generation locks the room before receipt hashing finishes",async()=>{
  const {spyOn}=await import("bun:test"),f=fixture(true),response=await f.outcome("unused","delete",null,2);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(f.body)));
  let hashing=false,fenced=false,release=(_bytes:ArrayBuffer)=>{};
  const c=f.controller((async(path:string)=>path.endsWith(f.content.id)?f.current():{...response,operation:{...response.operation,operationId:path.split("/").at(-1)!}}) as typeof api,()=>{fenced=true;});
  const spy=spyOn(crypto.subtle,"digest").mockImplementation(()=>{hashing=true;return new Promise<ArrayBuffer>(resolve=>{release=resolve;});});
  const pending=c.delete(f.blockId,f.placement,3,f.body).catch(reason=>reason);
  try{await until(()=>hashing);expect(fenced).toBe(true);expect(c.view.pending).toBe(true);release(hash);expect((await pending).message).toContain("confirmed in an earlier Draft");}
  finally{spy.mockRestore();release(hash);c.destroy();await pending;f.doc.destroy();}
});

test("Text deletion review flushes native changes before reading exact current body and gap",async()=>{
  const f=fixture(true);let flushed=false;
  const c=new DraftTextController(f.content.id,1,f.doc,{} as HocuspocusProvider,()=>{},async()=>{},()=>true,
    (async()=>{expect(flushed).toBe(true);return f.current();}) as typeof api,()=>{},()=>true,()=>{},async()=>{flushed=true;});
  try{const review=await c.reviewDeletion(f.blockId);expect(review.revision).toBe(3);expect(review.placement).toEqual(f.placement);expect(review.draft.sections[0]!.blocks[0]).toMatchObject({type:"text",body:f.body});expect(c.view.pending).toBe(false);}
  finally{c.destroy();f.doc.destroy();}
});
