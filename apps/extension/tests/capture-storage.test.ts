import { expect, test } from "bun:test";
import { CaptureStorage, CAPTURE_STORAGE_KEY, CAPTURE_MAX_PNG_BYTES, sameCaptureScope, validateCaptureRecord, type CaptureStorageAdapter } from "../src/capture-storage";
import type { CaptureRecord, ServerCaptureReceipt } from "../src/capture-types";
import type { CaptureDestination } from '@ossie/shared';
const id = "01K6DECKBR89TE8WT9PS38EVKN";
const uuid = "3b749df4-2b8a-45b1-89e4-a11f9ce4e612";
function record(): CaptureRecord {
  return { version: 1, scope: { instanceId: id, origin: "http://localhost:4000", actorId: id, organizationId: id, projectId: id, kind: "document", instanceLabel: "Local", organizationName: "Org", projectName: "Project" },
    createOperationId: uuid, serverReceipt: null, localState: "paused", pendingAction: null, finish: null, saved: null, error: null };
}
function fake() {
  let stored: Record<string, unknown> = {};
  let fail = false;
  const writes: Record<string, unknown>[] = [];
  const adapter: CaptureStorageAdapter = { get: async () => structuredClone(stored), set: async value => { if (fail) throw new Error("quota"); stored = { ...stored, ...structuredClone(value) }; writes.push(value); }, remove: async key => { if (fail) throw new Error("quota"); delete stored[key]; } };
  return { adapter, writes, fail: () => { fail = true; }, inject: (value: unknown) => { stored[CAPTURE_STORAGE_KEY] = value; } };
}
test("capture restart pauses recording and retains only exact bound pending operation", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  value.localState = "recording";
  value.pendingAction = { operationId: uuid, metadata: { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() }, pngDataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  await store.save(value, null);
  expect((await store.read({ restart: true }))?.localState).toBe("paused");
  expect((await store.read())?.createOperationId).toBe(uuid);
  expect((await store.read())?.pendingAction).toEqual(value.pendingAction);
  f.fail();
  await expect(store.save({ ...value, localState: "interrupted" }, uuid)).rejects.toThrow();
  expect((await store.read())?.pendingAction).toEqual(value.pendingAction);
  expect(JSON.stringify(f.writes)).not.toContain("tabId");
});
test("storage rejects private extra fields, mismatched scope, stale replacement and malformed persisted state", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  await expect(store.save({ ...value, credential: "secret" } as CaptureRecord, uuid)).rejects.toThrow();
  await expect(store.save({ ...value, scope: { ...value.scope, origin: "http://localhost:4001" } }, uuid)).rejects.toThrow();
  await expect(store.clear("unrelated")).rejects.toThrow();
  f.inject({ ...value, binding: { tabId: 3, nonce: "old" } });
  await expect(store.read()).rejects.toThrow();
});
test("quota and byte bounds preserve the last durable item without accepting another capture", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  const metadata = { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() };
  const bytes = Buffer.alloc(CAPTURE_MAX_PNG_BYTES + 1); bytes.set([137,80,78,71,13,10,26,10]);
  await expect(store.save({ ...value, pendingAction: { operationId: uuid, metadata, pngDataUrl: "data:image/png;base64," + bytes.toString("base64") } }, uuid)).rejects.toThrow();
  f.fail();
  await expect(store.save({ ...value, localState: "interrupted" }, uuid)).rejects.toThrow();
  expect((await store.read())?.localState).toBe("paused");
});

test("parallel writes serialize and freeze pending proposals without leaking a replacement across captures", async () => {
  const f = fake(), store = new CaptureStorage(f.adapter), value = record();
  await store.save(value, null);
  const first = store.save({ ...value, error: "First" }, uuid);
  const second = store.save({ ...value, error: "Second" }, uuid);
  await Promise.all([first, second]); expect((await store.read())?.error).toBe("Second");
  const pending = { operationId: uuid, metadata: { instruction: "Click button", pageTitle: "", sourceUrl: "https://example.test/", viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: "button", role: null }, capturedAt: new Date().toISOString() }, pngDataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  await store.save({ ...value, pendingAction: pending }, uuid);
  await expect(store.save({ ...value, pendingAction: { ...pending, metadata: { ...pending.metadata, instruction: "Changed proposal" } } }, uuid)).rejects.toThrow();
  expect((await store.read())?.pendingAction?.metadata.instruction).toBe("Click button");
  await store.clear(uuid);
  const nextId = "3b749df4-2b8a-45b1-89e4-a11f9ce4e613";
  await store.save({ ...value, createOperationId: nextId }, null);
  await expect(store.clear(uuid)).rejects.toThrow();
  expect((await store.read())?.createOperationId).toBe(nextId);
});

const targetId = (n: number) => id.slice(0,20) + String(n).padStart(6,'0');
function destination(kind: 'document' | 'demo'): Extract<CaptureDestination,{type:'existing'}> {
 const common = { type: 'existing' as const, contentId: targetId(1), expectedGeneration: 2, expectedRevision: 17 };
 return kind === 'document' ? { ...common,kind,placement:{sectionId:targetId(2),previousBlockId:targetId(3),nextBlockId:targetId(4)} }
  : { ...common,kind,placement:{chapterId:targetId(2),previousScreenId:targetId(3),nextScreenId:targetId(4)} };
}
function bound(kind: 'document' | 'demo' = 'document') {
 const value = record();
 return { ...value,scope: { ...value.scope,kind,destination: destination(kind) } };
}
function serverReceipt(value: CaptureRecord, destination?: CaptureDestination): ServerCaptureReceipt & { destination?: CaptureDestination } {
 return { id: targetId(5),instanceId: value.scope.instanceId,origin: value.scope.origin,
  organizationId: value.scope.organizationId,projectId: value.scope.projectId,kind: value.scope.kind,
  state: 'paused',revision: 1,confirmedCount: 0,startedAt: '2026-10-05T00:00:00Z',updatedAt: '2026-10-05T00:00:00Z',
  recoveryDeadline: '2026-11-04T00:00:00Z',contentId: null,finishedAt: null,...(destination ? {destination} : {}) };
}

test('both-kind existing destinations survive actual device saves, copied reads and recording restart without tab authority', async () => {
 for (const kind of ['document','demo'] as const) {
  const f = fake(),store = new CaptureStorage(f.adapter),value = bound(kind);
  value.localState = 'recording';
  value.pendingAction = { operationId: uuid,metadata: {instruction:'Open references',pageTitle:'References',sourceUrl:'https://example.test/',
   viewport:{width:800,height:600},click:{x:.5,y:.5},target:{tag:'button',role:null},capturedAt:'2026-10-05T00:00:00Z'},
   pngDataUrl:'data:image/png;base64,iVBORw0KGgo=' };
  await store.save(value,null);
  const original = structuredClone(value.scope.destination); value.scope.destination.contentId = targetId(99);
  const restarted = await store.read({restart:true});
  expect(restarted?.localState).toBe('paused');
  expect((restarted?.scope as typeof value.scope).destination).toEqual(original);
  (restarted!.scope as typeof value.scope).destination.expectedRevision = 99;
  expect(((await store.read())?.scope as typeof value.scope).destination).toEqual(original);
  expect(restarted?.pendingAction).toEqual(value.pendingAction);
  f.fail(); const retained = (await store.read())!;
  await expect(store.save({...retained,error:'Retry needed'},uuid)).rejects.toThrow();
  expect((await store.read())?.pendingAction).toEqual(value.pendingAction);
  expect(((await store.read())?.scope as typeof value.scope).destination).toEqual(original);
  expect(JSON.stringify(f.writes)).not.toMatch(/tabId|windowId|credential/);
 }
});

test('one create operation cannot replace existing Content, parent, gap, kind or initial fences, including serialized saves', async () => {
 for (const kind of ['document','demo'] as const) {
  const f = fake(),store = new CaptureStorage(f.adapter),value = bound(kind); await store.save(value,null);
  const original = JSON.stringify(await store.read()),writes = f.writes.length;
  const parentKey = kind === 'document' ? 'sectionId' : 'chapterId';
  const previousKey = kind === 'document' ? 'previousBlockId' : 'previousScreenId';
  const nextKey = kind === 'document' ? 'nextBlockId' : 'nextScreenId';
  const altered = [
   {...value.scope.destination,contentId:targetId(99)}, {...value.scope.destination,expectedGeneration:3},
   {...value.scope.destination,expectedRevision:18}, {type:'new',kind},
   {...value.scope.destination,placement:{...value.scope.destination.placement,[parentKey]:targetId(99)}},
   {...value.scope.destination,placement:{...value.scope.destination.placement,[previousKey]:null}},
   {...value.scope.destination,placement:{...value.scope.destination.placement,[nextKey]:targetId(99)}},
  ];
  await Promise.all(altered.map(async replacement => {
   await expect(store.save({...value,scope:{...value.scope,destination:replacement}} as CaptureRecord,uuid)).rejects.toThrow();
  }));
  await expect(store.save({...value,scope:{...value.scope,kind:kind==='document'?'demo':'document'}} as CaptureRecord,uuid)).rejects.toThrow();
  expect(JSON.stringify(await store.read())).toBe(original);expect(f.writes.length).toBe(writes);
  const reordered = JSON.parse(JSON.stringify(value.scope.destination));
  const equivalent = {placement:reordered.placement,expectedRevision:17,expectedGeneration:2,contentId:targetId(1),kind,type:'existing'};
  await store.save({...value,scope:{...value.scope,destination:equivalent}} as CaptureRecord,uuid);
  expect(sameCaptureScope(value.scope,(await store.read())!.scope)).toBe(true);
 }
});

test('an existing local binding requires the same exact server descriptor instead of accepting an omitted/new/foreign receipt', async () => {
 for (const kind of ['document','demo'] as const) {
  const f = fake(),store = new CaptureStorage(f.adapter),value = bound(kind);await store.save(value,null);
  for (const choice of [undefined,{type:'new',kind},{...value.scope.destination,contentId:targetId(99)},
   {...value.scope.destination,expectedRevision:18},{...value.scope.destination,title:'foreign private title'}]) {
   await expect(store.save({...value,serverReceipt:serverReceipt(value,choice as CaptureDestination)},uuid)).rejects.toThrow();
   expect((await store.read())?.serverReceipt).toBeNull();
  }
  await store.save({...value,serverReceipt:serverReceipt(value,value.scope.destination)},uuid);
  expect((await store.read())?.serverReceipt).toEqual(serverReceipt(value,value.scope.destination));
 }
});

test('existing scope cannot submit the live new-Draft Finish fallback or confirm another saved Content', async () => {
 const f = fake(),store = new CaptureStorage(f.adapter),value = bound();
 value.serverReceipt = serverReceipt(value,value.scope.destination);await store.save(value,null);
 const fallback: CaptureRecord = {...value,localState:'finalizing',finish:{operationId:uuid,proposal:{operationId:uuid,revision:1,
  destination:{type:'new',kind:'document'},title:'Fallback Document',summary:'',actions:[{actionId:targetId(6),instruction:'Open references',altText:'References page'}]}}};
 await expect(store.save(fallback,uuid)).rejects.toThrow();expect((await store.read())?.finish).toBeNull();
 const complete: CaptureRecord = {...value,localState:'saved',serverReceipt:{...value.serverReceipt!,state:'finished',contentId:targetId(1),finishedAt:'2026-10-05T00:01:00Z'},
  saved:{id:targetId(1),kind:'document',title:'Check references',portalPath:'/projects/test'}};
 await expect(store.save({...complete,saved:{...complete.saved!,id:targetId(99)}},uuid)).rejects.toThrow();
 await expect(store.save({...complete,serverReceipt:{...complete.serverReceipt!,contentId:targetId(99)}},uuid)).rejects.toThrow();
 await store.save(complete,uuid);expect((await store.read())?.saved?.id).toBe(targetId(1));
});

test('legacy missing destination keeps its original bytes and is equivalent only to an explicit new destination', async () => {
 const value = record(),before = JSON.stringify(value);
 expect(JSON.stringify(validateCaptureRecord(value))).toBe(before);
 const explicit = {...value,scope:{...value.scope,destination:{type:'new' as const,kind:'document' as const}}};
 expect(sameCaptureScope(value.scope,explicit.scope)).toBe(true);
 expect(sameCaptureScope(value.scope,bound().scope)).toBe(false);
 const f = fake(),store = new CaptureStorage(f.adapter);await store.save(value,null);await store.save(explicit,uuid);
 await store.save({...explicit,serverReceipt:serverReceipt(value)},uuid);
 expect((await store.read())?.serverReceipt?.id).toBe(targetId(5));
 await expect(store.save({...value,scope:bound().scope},uuid)).rejects.toThrow();
 expect((await store.read())?.scope).toEqual(explicit.scope);
});

test('malformed destinations and wrong-kind/scope overrides never enter the protected recovery record', async () => {
 const f = fake(),store = new CaptureStorage(f.adapter),value = bound();
 for (const candidate of [null,{},[],{...value.scope.destination,projectId:targetId(99)},
  {...value.scope.destination,kind:'demo'}, {...value.scope.destination,expectedGeneration:0},
  {...value.scope.destination,placement:{sectionId:targetId(2),previousBlockId:targetId(3),nextBlockId:targetId(3)}}]) {
  await expect(store.save({...value,scope:{...value.scope,destination:candidate}} as CaptureRecord,null)).rejects.toThrow();
 }
 expect(f.writes).toEqual([]);expect(await store.read()).toBeNull();
});

function finishRecord(): CaptureRecord {
 const value=record();
 return {...value,localState:'finalizing',finish:{operationId:uuid,proposal:{operationId:uuid,revision:1,destination:{type:'new',kind:'document'},title:'Reviewed steps',summary:'',actions:[{actionId:id,instruction:'Open references',altText:'References page'}]}}};
}
function redactionFinishRecord(kind:'document'|'demo',existing:boolean):CaptureRecord {
 const value=existing?bound(kind):record();value.scope.kind=kind;value.localState='finalizing';
 const actions=[{actionId:id,instruction:'Open references',altText:'References page'}];
 value.finish={operationId:uuid,proposal:existing
  ?{operationId:uuid,revision:1,destination:destination(kind),actions}
  :{operationId:uuid,revision:1,destination:{type:'new',kind},title:'Reviewed capture',summary:'',actions}};
 return value;
}
test('both-kind new/existing frozen Finish retains exact redaction UUID bytes and legacy absence through restart',async()=>{
 const upper='ABCDEF12-3456-7890-ABCD-EF1234567890';
 for(const kind of ['document','demo'] as const)for(const existing of [false,true])for(const operation of [upper,undefined]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=redactionFinishRecord(kind,existing);
  if(operation!==undefined)Object.assign(value.finish!.proposal.actions[0]!,{redactionOperationId:operation});
  const original=JSON.stringify(value);await store.save(value,null);
  Object.assign(value.finish!.proposal.actions[0]!,{redactionOperationId:uuid});
  const restarted=(await new CaptureStorage(f.adapter).read({restart:true}))!;
  expect(JSON.stringify(restarted)).toBe(original);
  expect(Object.hasOwn(restarted.finish!.proposal.actions[0]!,'redactionOperationId')).toBe(operation!==undefined);
  const writes=f.writes.length;
  Object.assign(restarted.finish!.proposal.actions[0]!,{redactionOperationId:operation===undefined?upper:upper.toLowerCase()});
  await expect(store.save(restarted,uuid)).rejects.toThrow('Resolve the original pending operation');
  expect(JSON.stringify(await store.read())).toBe(original);expect(f.writes.length).toBe(writes);
 }
});
test('malformed or privately overridden frozen redaction selections cannot enter device recovery',async()=>{
 const operation='abcdef12-3456-7890-abcd-ef1234567890';
 const invalid=[...([undefined,null,'',0,{},[],operation+'-extra','not-a-uuid'].map(redactionOperationId=>({redactionOperationId}))),
  {redactionOperationId:operation,assetId:targetId(3)},{redactionOperationId:operation,sourceAssetId:targetId(3)},
  {redactionOperationId:operation,proposalDigest:'a'.repeat(64)}];
 for(const kind of ['document','demo'] as const)for(const existing of [false,true])for(const extra of invalid){
  const f=fake(),store=new CaptureStorage(f.adapter),value=redactionFinishRecord(kind,existing);
  Object.assign(value.finish!.proposal.actions[0]!,extra);
  await expect(store.save(value,null)).rejects.toThrow();expect(f.writes).toHaveLength(0);expect(await store.read()).toBeNull();
 }
});
test('ordered annotation Finish proposals survive restart and cannot change during unknown recovery',async()=>{
 const marks=[{id:targetId(21),type:'arrow',x:.8,y:.1,endX:.2,endY:.9,label:'  Follow <this> 🐙  '},
  {id:targetId(22),type:'blur',x:.4,y:.4,width:.2,height:.1,label:'Visual blur'}];
 for(const annotations of [undefined,[],marks]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=finishRecord();
  if(annotations!==undefined)Object.assign(value.finish!.proposal.actions[0]!,{annotations});
  const original=JSON.stringify(value);await store.save(value,null);
  const restart=await new CaptureStorage(f.adapter).read({restart:true});expect(JSON.stringify(restart)).toBe(original);
  expect(Object.hasOwn(restart!.finish!.proposal.actions[0]!,'annotations')).toBe(annotations!==undefined);
  Object.assign(restart!.finish!.proposal.actions[0]!,{annotations:[{...marks[0]!,label:'Changed'}]});
  await expect(store.save(restart!,uuid)).rejects.toThrow('Resolve the original pending operation');
  expect(JSON.stringify(await store.read())).toBe(original);
 }
});
test('malformed annotations and Demo annotations reject before device persistence',async()=>{
 const mark={id:targetId(21),type:'box',x:0,y:0,width:1,height:1,label:'Whole image'};
 for(const annotations of [undefined,null,[{...mark,width:0}],[mark,mark],[{...mark,label:'\uD800'}],[{...mark,type:'redaction'}]]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=finishRecord();Object.assign(value.finish!.proposal.actions[0]!,{annotations});
  await expect(store.save(value,null)).rejects.toThrow();expect(f.writes).toHaveLength(0);
 }
 const value=finishRecord();value.scope.kind='demo';value.finish!.proposal.destination.kind='demo';
 for(const annotations of [[],[mark]]){
  Object.assign(value.finish!.proposal.actions[0]!,{annotations});expect(()=>validateCaptureRecord(value)).toThrow();
 }
});
test('Finish source-link choice preserves absent legacy bytes and exact true/false across immutable save and restart', async()=>{
 for(const flag of [undefined,true,false]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=finishRecord();
  const action=value.finish!.proposal.actions[0]!;
  if(flag!==undefined)Object.assign(action,{includeSourceLink:flag});
  const original=JSON.stringify(value);
  await store.save(value,null);
  Object.assign(action,{includeSourceLink:flag===undefined?false:!flag});
  const restarted=await new CaptureStorage(f.adapter).read({restart:true});
  expect(JSON.stringify(restarted)).toBe(original);
  expect(Object.hasOwn(restarted!.finish!.proposal.actions[0]!,'includeSourceLink')).toBe(flag!==undefined);
  Object.assign(restarted!.finish!.proposal.actions[0]!,{includeSourceLink:true});
  expect(JSON.stringify(await store.read())).toBe(original);
 }
});
test('a present Finish source-link flag rejects undefined and non-booleans before any device write',async()=>{
 for(const wrong of [undefined,null,0,1,'false','true',{},[]]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=finishRecord();
  Object.assign(value.finish!.proposal.actions[0]!,{includeSourceLink:wrong});
  await expect(store.save(value,null)).rejects.toThrow();
  expect(f.writes).toHaveLength(0);expect(await store.read()).toBeNull();
 }
});
test('unknown Finish cannot change a source-link flag or convert its legacy omission to an explicit choice',async()=>{
 for(const flag of [undefined,true,false]){
  const f=fake(),store=new CaptureStorage(f.adapter),value=finishRecord();
  if(flag!==undefined)Object.assign(value.finish!.proposal.actions[0]!,{includeSourceLink:flag});
  await store.save(value,null);const original=JSON.stringify(await store.read()),writes=f.writes.length;
  const changed=structuredClone(value);Object.assign(changed.finish!.proposal.actions[0]!,{includeSourceLink:flag===false?true:false});
  await expect(store.save(changed,uuid)).rejects.toThrow('Resolve the original pending operation');
  expect(JSON.stringify(await store.read())).toBe(original);expect(f.writes.length).toBe(writes);
 }
});
test('Demo Finish retains legacy actions but rejects the Document-only source-link flag',async()=>{
 const value=finishRecord();value.scope.kind='demo';value.finish!.proposal.destination.kind='demo';
 expect(validateCaptureRecord(value)).toEqual(value);
 for(const flag of [true,false]){
  const changed=structuredClone(value);Object.assign(changed.finish!.proposal.actions[0]!,{includeSourceLink:flag});
  expect(()=>validateCaptureRecord(changed)).toThrow();
 }
});

test('retake restart retains exact candidate intent and PNG without restoring recording authority or mutating legacy bytes', async()=>{
 const f=fake(),store=new CaptureStorage(f.adapter),value=record();
 const legacy=JSON.stringify(validateCaptureRecord(value));expect(legacy).toBe(JSON.stringify(value));expect(Object.hasOwn(validateCaptureRecord(value),'retake')).toBe(false);
 value.serverReceipt=serverReceipt(value);value.localState='recording';
 value.retake={review:{title:'Unfinished',summary:'',actions:[{actionId:targetId(1),instruction:'',altText:''}],excluded:[],selectedActionId:targetId(1)},
  pending:{sourceActionId:targetId(1),operationId:uuid},results:[]};
 value.pendingAction={operationId:uuid,metadata:{instruction:'Fresh click',pageTitle:'',sourceUrl:'https://example.test/',viewport:{width:800,height:600},click:{x:.1,y:.9},target:{tag:'button',role:null},capturedAt:'2026-10-05T00:00:00Z'},pngDataUrl:'data:image/png;base64,iVBORw0KGgo='};
 await store.save(value,null);const restarted=(await store.read({restart:true}))!;
 expect(restarted.localState).toBe('paused');expect(restarted.pendingAction).toEqual(value.pendingAction);expect(restarted.retake).toEqual(value.retake);
 restarted.retake!.review.actions[0]!.instruction='Changed copy';expect((await store.read())!.retake!.review.actions[0]!.instruction).toBe('');
 expect(JSON.stringify(f.writes)).not.toContain('tabId');
 const replacement={...value,pendingAction:null,retake:{...value.retake,pending:{sourceActionId:targetId(1),operationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e613'}}};
 await expect(store.save(replacement,uuid)).rejects.toThrow('original pending');
 expect((await store.read())!.retake!.pending).toEqual(value.retake.pending);
});

test('confirmed retake associations remain append-only and choices cannot silently promote or replace candidates', async()=>{
 const f=fake(),store=new CaptureStorage(f.adapter),value=record();value.serverReceipt=serverReceipt(value);value.localState='reviewing';
 value.retake={review:{title:'Review',summary:'',actions:[{actionId:targetId(1),instruction:'One',altText:'One'}],excluded:[],selectedActionId:targetId(1)},pending:null,
  results:[{sourceActionId:targetId(1),candidateActionId:targetId(2),operationId:uuid,choice:null}]};
 await store.save(value,null);
 const dropped={...value,retake:{...value.retake,results:[]}};
 await expect(store.save(dropped,uuid)).rejects.toThrow('confirmed retake');
 const ordinaryCandidate={...dropped,retake:{...dropped.retake,review:{...dropped.retake.review,actions:[{actionId:targetId(2),instruction:'Candidate',altText:'Candidate'}],selectedActionId:targetId(2)}}};
 await expect(store.save(ordinaryCandidate,uuid)).rejects.toThrow('confirmed retake');
 const reassigned={...value,retake:{...value.retake,results:[{...value.retake.results[0]!,candidateActionId:targetId(3)}]}};
 await expect(store.save(reassigned,uuid)).rejects.toThrow('confirmed retake');
 const omitted={...value};delete omitted.retake;await expect(store.save(omitted,uuid)).rejects.toThrow('retake recovery');
 const chosen={...value,retake:{...value.retake,results:[{...value.retake.results[0]!,choice:'original' as const}]}};
 await store.save(chosen,uuid);
 await expect(store.save(value,uuid)).rejects.toThrow('confirmed retake');
 const alternate={...chosen,retake:{...chosen.retake,results:[{...chosen.retake.results[0]!,choice:'candidate' as const}],review:{...chosen.retake.review,actions:[{actionId:targetId(2),instruction:'Candidate',altText:'Candidate'}],selectedActionId:targetId(2)}}};
 await expect(store.save(alternate,uuid)).rejects.toThrow('confirmed retake');
 const appended={...chosen,retake:{...chosen.retake,review:{...chosen.retake.review,title:'Edited review',actions:[{actionId:targetId(1),instruction:'Edited',altText:''}]},
  results:[...chosen.retake.results,{sourceActionId:targetId(1),candidateActionId:targetId(3),operationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e613',choice:null}]}};
 await store.save(appended,uuid);expect((await store.read())!.retake).toEqual(appended.retake);
 const saved={...omitted,localState:'saved' as const,saved:{id:targetId(9),kind:'document' as const,title:'Saved',portalPath:'/documents/'+targetId(9)}};
 await expect(store.save(saved,uuid)).rejects.toThrow('retake recovery');
 saved.serverReceipt={...value.serverReceipt,state:'finished',contentId:targetId(9),finishedAt:'2026-10-05T00:01:00Z',revision:2};
 await store.save(saved,uuid);expect(Object.hasOwn((await store.read())!,'retake')).toBe(false);
});

test('canceling a standalone retake arm keeps its review recovery until explicit clear', async()=>{
 const f=fake(),store=new CaptureStorage(f.adapter),value=record();value.serverReceipt=serverReceipt(value);value.localState='reviewing';
 value.retake={review:{title:'Local edits',summary:'',actions:[{actionId:targetId(1),instruction:'Edit',altText:''}],excluded:[],selectedActionId:targetId(1)},pending:{sourceActionId:targetId(1),operationId:uuid},results:[]};
 await store.save(value,null);const dropped={...value};delete dropped.retake;
 await expect(store.save(dropped,uuid)).rejects.toThrow('retake recovery');
 await store.save({...value,retake:{...value.retake,pending:null}},uuid);
 expect((await store.read())!.retake!.review).toEqual(value.retake.review);
 await store.clear(uuid);expect(await store.read()).toBeNull();
});
