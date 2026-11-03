import {expect,test} from 'bun:test';
import type {TransactionSQL} from 'bun';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import sharp from 'sharp';
import {ApiError} from './core';
import {mediaStorageConfig,newStorageKey,writeMediaFile,readMediaFile} from './media-storage';
import {readCaptureFinishInputs} from './capture-finish-inputs';
import {buildCaptureDraft,decodeDraft,prepareDocumentCaptureInsertion,prepareDemoCaptureInsertion} from '@ossie/shared';
import {finishProposal,reviewedCaptureActions} from './content-validation';
import {existingCaptureFinishProposal} from './capture-existing-validation';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const projectId=id(1),sessionId=id(2),hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const redactionOperationId='ABCDEF12-3456-7890-ABCD-EF1234567890';
test('new and existing Document/Demo Finish preserve legacy bytes and normalize optional redaction receipts',()=>{
 for(const kind of ['document','demo'] as const){
  const action={actionId:id(4),instruction:'  Reviewed  ',altText:'  Accessible  '};
  const operationId='1ea64a2c-5564-4e83-916f-5ef9a4c67268';
  const destination=kind==='document'
   ?{type:'existing' as const,kind,contentId:id(7),expectedGeneration:1,expectedRevision:2,placement:{sectionId:id(8),previousBlockId:null,nextBlockId:null}}
   :{type:'existing' as const,kind,contentId:id(7),expectedGeneration:1,expectedRevision:2,placement:{chapterId:id(8),previousScreenId:null,nextScreenId:null}};
  const parseNew=(actions:unknown)=>finishProposal({operationId,revision:3,destination:{type:'new',kind},title:'Capture',summary:'',actions});
  const parseExisting=(actions:unknown)=>existingCaptureFinishProposal({operationId,revision:3,destination,actions},destination);
  for(const parse of [parseNew,parseExisting]){
   const legacy=parse([action]).actions;
   expect(JSON.stringify(legacy)).toBe(`[{"actionId":"${id(4)}","instruction":"Reviewed","altText":"Accessible"}]`);
   expect(Object.hasOwn(legacy[0]!,'redactionOperationId')).toBe(false);
   const parsed=parse([{...action,redactionOperationId}]).actions;
   expect(parsed).toEqual([{actionId:id(4),instruction:'Reviewed',altText:'Accessible',redactionOperationId:redactionOperationId.toLowerCase()}]);
   expect(hash(Buffer.from(JSON.stringify(parsed)))).not.toBe(hash(Buffer.from(JSON.stringify(legacy))));
  }
 }
});
test('redaction selection copies Document annotations without accepting asset authority or invalid operation references',()=>{
 const annotations=[{id:id(9),type:'box' as const,x:0,y:0,width:.5,height:.5,label:'Source region'}];
 const action={actionId:id(4),instruction:'Reviewed',altText:'Accessible',includeSourceLink:false,annotations,redactionOperationId};
 const parsed=reviewedCaptureActions([action]);
 expect(parsed[0]!.annotations).toEqual(annotations);
 expect(parsed[0]!.annotations).not.toBe(annotations);
 expect(parsed[0]!.annotations![0]).not.toBe(annotations[0]);
 annotations[0]!.label='Changed after parsing';
 expect(parsed[0]!.annotations![0]!.label).toBe('Source region');
 expect(action.redactionOperationId).toBe(redactionOperationId);
 for(const value of [null,undefined,'',1,{},'not-a-uuid','abcdef12-3456-7890-abcd-ef1234567890-extra']){
  expect(()=>reviewedCaptureActions([{...action,redactionOperationId:value}])).toThrow(ApiError);
 }
 for(const extra of [{assetId:id(3)},{sourceAssetId:id(3)},{proposalDigest:'a'.repeat(64)},{region:{x:0,y:0,width:1,height:1}},{captureSessionId:sessionId}]){
  expect(()=>reviewedCaptureActions([{...action,...extra}])).toThrow(ApiError);
 }
});
async function fixture(){
 const root=await mkdtemp('/tmp/ossie-capture-original-check-088-'),storage=mediaStorageConfig({storageRoot:root,maxFileBytes:1});
 const bytes=await sharp({create:{width:20,height:12,channels:4,background:'purple'}}).png().toBuffer(),key=newStorageKey();
 await writeMediaFile(storage,key,bytes);
 const assets=new Map([[id(3),{id:id(3),title:'Private image title',altText:'Private asset alt',mimeType:'image/png',filename:'Private file.png',
  width:20,height:12,original_key:key,size:bytes.length,sha256:hash(bytes)}]]);
 const actions=new Map([4,5,6].map((n)=>[id(n),{asset_id:id(3),source_url:'https://example.test/action-'+n,click_x:n/10,click_y:.75,width:20,height:12}]));
 const calls: {sql:string;values:unknown[]}[]=[],originals:string[]=[];
 const control={claimed:true,afterAction:()=>{}};
 const raw=async(strings:TemplateStringsArray,...values:unknown[])=>{
  const sql=strings.join('?').replace(/\s+/g,' ').trim();calls.push({sql,values});
  if(/^(INSERT|UPDATE|DELETE)\b/.test(sql))throw new Error('No mutation belongs to this verification');
  if(sql.includes('FROM capture_actions')){
   expect(values.slice(1)).toEqual([sessionId,projectId,projectId,sessionId]);
   const row=actions.get(String(values[0]));control.afterAction();return row&&control.claimed?[structuredClone(row)]:[];
  }
  if(sql.includes('FROM media_assets')){
   expect(values[0]).toBe(projectId);originals.push(String(values[1]));
   const row=assets.get(String(values[1]));return row?[structuredClone(row)]:[];
  }
  throw new Error('Unexpected query: '+sql);
 };
 return{root,storage,bytes,key,assets,actions,calls,originals,control,tx:raw as unknown as TransactionSQL,
  close:()=>rm(root,{recursive:true,force:true})};
}
const reviewed=()=>[6,4].map(n=>({actionId:id(n),instruction:'  Reviewed '+n+'  ',altText:'  Accessible '+n+'  '}));
test('reviewed Document marks survive verified original inputs and native Finish without changing captured pixels',async()=>{
 const f=await fixture();try{
  const marks=[
   {id:id(21),type:'highlight' as const,x:.1,y:.2,width:.3,height:.2,label:'  Choose <Workspace> 🐙  '},
   {id:id(22),type:'arrow' as const,x:.8,y:.1,endX:.2,endY:.9,label:'Follow this arrow'},
   {id:id(23),type:'box' as const,x:0,y:0,width:1,height:1,label:'Whole screenshot'},
   {id:id(24),type:'blur' as const,x:.4,y:.4,width:.2,height:.1,label:'Visual obscuring only'},
  ];
  const body={operationId:'1ea64a2c-5564-4e83-916f-5ef9a4c67268',revision:1,destination:{type:'new',kind:'document'},title:'Reviewed',summary:'',actions:reviewed()};
  const legacy=JSON.stringify(finishProposal(body));
  const raw=reviewed().map((row,index)=>({...row,annotations:index===0?marks:[]}));
  const proposal=finishProposal({...body,actions:raw}),original=JSON.stringify([...f.actions]);
  const inputs=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,proposal.actions,new AbortController().signal);
  raw[0]!.annotations[0]!.label='Changed caller';
  const result=buildCaptureDraft('document','Annotated','',inputs),draft=decodeDraft(result.state);
  if(draft.kind!=='document')throw Error('Document required');
  const first=draft.sections[0]!.blocks[0]!;if(first.type!=='step')throw Error('Step required');
  expect(first.annotations).toEqual([{...marks[0]!,label:'  Choose <Workspace> 🐙  '},...marks.slice(1)]);
  expect(first.assetId).toBe(id(3));expect(first.sourceUrl).toBeNull();
  expect(draft.sections[0]!.blocks[1]).toMatchObject({annotations:[]});
  expect(decodeDraft(result.state)).toEqual(result.canonical);
  expect(JSON.stringify([...f.actions])).toBe(original);expect(await readMediaFile(f.storage,f.key,f.bytes.length)).toEqual(f.bytes);
  expect(JSON.stringify(finishProposal(body))).toBe(legacy);
  expect(JSON.stringify(proposal)).not.toBe(legacy);
  expect(JSON.stringify(finishProposal({...body,actions:reviewed().map(row=>({...row,annotations:[]}))}))).not.toBe(legacy);
  expect(()=>finishProposal({...body,destination:{type:'new',kind:'demo'},actions:proposal.actions})).toThrow(ApiError);
  expect(()=>buildCaptureDraft('demo','Wrong kind','',inputs)).toThrow();
 }finally{await f.close();}
});

test('invalid reviewed marks reject before screenshot reads rather than being silently dropped',async()=>{
 const f=await fixture();try{
  const mark={id:id(21),type:'highlight',x:.1,y:.2,width:.3,height:.2,label:'Choose workspace'};
  for(const annotations of [undefined,null,{},[{...mark,width:0}],[{...mark,x:.9}],[{...mark,label:' '}],
   [{...mark,label:'\uD800'}],[{...mark,type:'redaction'}],[{...mark,assetId:id(99)}],[mark,mark],
   [{...mark,type:'arrow',endX:.3,endY:.4}],Array.from({length:201},()=>mark)]){
   await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed().map(row=>({...row,annotations})),new AbortController().signal),422);
   expect(f.calls).toEqual([]);
  }
 }finally{await f.close();}
});
test('legacy source choices never create new Step links and preserve immutable capture and proposal shapes',async()=>{
 const f=await fixture();try{
  const rows=JSON.stringify([...f.actions]),input=reviewed().map((row,index)=>({...row,includeSourceLink:index===1}));
  const inputs=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,input,new AbortController().signal);
  expect(inputs.map(row=>row.sourceUrl)).toEqual([null,null]);
  const legacy=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal);
  expect(legacy.map(row=>row.sourceUrl)).toEqual([null,null]);
  const draft=decodeDraft(buildCaptureDraft('document','Reviewed','',inputs).state);
  if(draft.kind!=='document')throw Error('Document required');
  expect(draft.sections[0]!.blocks.map(block=>block.type==='step'?block.sourceUrl:undefined)).toEqual([null,null]);
  const existing=buildCaptureDraft('document','Existing','',[{...inputs[0]!,sourceUrl:'https://example.test/existing'}]);
  if(existing.canonical.kind!=='document')throw Error('Document required');
  const section=existing.canonical.sections[0]!,original=section.blocks[0]!;
  const inserted=prepareDocumentCaptureInsertion(existing.state,inputs,{sectionId:section.id,previousBlockId:original.id,nextBlockId:null}).canonical;
  if(inserted.kind!=='document')throw Error('Document required');
  expect(inserted.sections[0]!.blocks.map(block=>block.type==='step'?block.sourceUrl:undefined)).toEqual(['https://example.test/existing',null,null]);
  expect(JSON.stringify([...f.actions])).toBe(rows);expect(await readMediaFile(f.storage,f.key,f.bytes.length)).toEqual(f.bytes);
  expect(reviewedCaptureActions(reviewed())).toEqual([6,4].map(n=>({actionId:id(n),instruction:'Reviewed '+n,altText:'Accessible '+n})));
 }finally{await f.close();}
});

test('capture source retirement preserves Demo Guide positions and next/finish navigation',async()=>{
 const f=await fixture();try{
  const inputs=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal);
  const fresh=buildCaptureDraft('demo','Demo','',inputs).canonical;
  if(fresh.kind!=='demo')throw Error('Demo required');
  const guides=fresh.chapters[0]!.screens.map(screen=>screen.overlays[0]);
  expect(guides.map(guide=>guide?.type==='guide'&&guide.destination)).toEqual([{type:'next'},{type:'finish'}]);
  expect(guides.map(guide=>guide?.type==='guide'&&guide.point)).toEqual([{x:.6,y:.75},{x:.4,y:.75}]);
  const original=buildCaptureDraft('demo','Existing','',[{...inputs[0]!,sourceUrl:'https://example.test/capture'}]);
  if(original.canonical.kind!=='demo')throw Error('Demo required');
  const chapter=original.canonical.chapters[0]!,next=chapter.screens[0]!;
  const result=prepareDemoCaptureInsertion(original.state,inputs,{chapterId:chapter.id,previousScreenId:null,nextScreenId:next.id}).canonical;
  if(result.kind!=='demo')throw Error('Demo required');
  const screens=result.chapters[0]!.screens;
  expect(screens.slice(0,2).map(screen=>screen.overlays[0]?.type==='guide'&&screen.overlays[0].destination)).toEqual([{type:'next'},{type:'next'}]);
  expect(screens[2]).toEqual(next);
 }finally{await f.close();}
});

test('Finish binds the source choice to its proposal while refusing arbitrary URLs, malformed flags and Demo promises',async()=>{
 const body={operationId:'1ea64a2c-5564-4e83-916f-5ef9a4c67268',revision:1,destination:{type:'new',kind:'document'},title:'Reviewed',summary:'',actions:reviewed()};
 const legacy=finishProposal(body),included=finishProposal({...body,actions:reviewed().map(row=>({...row,includeSourceLink:true}))}),
  omitted=finishProposal({...body,actions:reviewed().map(row=>({...row,includeSourceLink:false}))});
 expect(legacy.actions.every(row=>!Object.hasOwn(row,'includeSourceLink'))).toBe(true);
 expect(included.actions.every(row=>row.includeSourceLink===true)).toBe(true);expect(omitted.actions.every(row=>row.includeSourceLink===false)).toBe(true);
 expect(hash(Buffer.from(JSON.stringify(included)))).not.toBe(hash(Buffer.from(JSON.stringify(omitted))));
 const f=await fixture();try{
  for(const extra of [{includeSourceLink:'false'},{includeSourceLink:0},{includeSourceLink:null},{includeSourceLink:undefined},{sourceUrl:'https://other.test/'}]){
   await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed().map(row=>({...row,...extra})),new AbortController().signal),422);
   expect(f.calls).toEqual([]);
  }
  expect(()=>finishProposal({...body,destination:{type:'new',kind:'demo'},actions:omitted.actions})).toThrow(ApiError);
 }finally{await f.close();}
});
async function rejects(work:()=>Promise<unknown>,status:number){
 try{await work();throw new Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();expect(String(error)).not.toMatch(/Private image|Private file|ossie-capture-original-check/);}
}

test('selected action order and reviewed labels survive while clicks/images come from verified immutable originals',async()=>{
 const f=await fixture();try{
  const input=reviewed(),before=JSON.stringify(input),rows=JSON.stringify([...f.actions]);
  const result=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,input,new AbortController().signal);
  expect(result).toEqual([6,4].map(n=>({assetId:id(3),width:20,height:12,instruction:'Reviewed '+n,altText:'Accessible '+n,
   sourceUrl:null,click:{x:n/10,y:.75}})));
  expect(f.originals).toEqual([id(3)]);expect(JSON.stringify(input)).toBe(before);expect(JSON.stringify([...f.actions])).toBe(rows);
  expect(await readMediaFile(f.storage,f.key,f.bytes.length)).toEqual(f.bytes);
 }finally{await f.close();}
});

test('all distinct originals are checked once in stable asset order without reordering the chosen actions',async()=>{
 const f=await fixture();try{
  const secondKey=newStorageKey();await writeMediaFile(f.storage,secondKey,f.bytes);
  f.assets.set(id(8),{...f.assets.get(id(3))!,id:id(8),original_key:secondKey});f.actions.get(id(6))!.asset_id=id(8);
  const result=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal);
  expect(f.originals).toEqual([id(3),id(8)]);expect(result.map(input=>input.assetId)).toEqual([id(8),id(3)]);
 }finally{await f.close();}
});

test('missing actions or capture claims and invalid reviews fail before original reads, never substitute another action',async()=>{
 const f=await fixture();try{
  for(const invalid of [[],[...reviewed(),reviewed()[0]],reviewed().map(row=>({...row,assetId:id(8)}))]){
   await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,invalid,new AbortController().signal),422);expect(f.calls).toEqual([]);
  }
  f.control.claimed=false;
  await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal),422);
  expect(f.originals).toEqual([]);f.control.claimed=true;f.actions.delete(id(4));
  await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal),422);
  expect(f.originals).toEqual([]);
 }finally{await f.close();}
});

test('missing, hash/size/geometry mismatch and hash-matching corrupt image reject the entire selected batch without exposing paths',async()=>{
 for(const failure of ['missing','hash','size','geometry','actionGeometry','corrupt']){
  const f=await fixture();try{
   const asset=f.assets.get(id(3))!;
   if(failure==='missing')asset.original_key=newStorageKey();
   if(failure==='hash')asset.sha256='0'.repeat(64);
   if(failure==='size')asset.size++;
   if(failure==='geometry')asset.width++;
   if(failure==='actionGeometry')f.actions.get(id(4))!.width++;
   if(failure==='corrupt'){
    const invalid=Buffer.from('This is not an image'),key=newStorageKey();await writeMediaFile(f.storage,key,invalid);
    asset.original_key=key;asset.size=invalid.length;asset.sha256=hash(invalid);
   }
   await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),new AbortController().signal),409);
   expect(await readMediaFile(f.storage,f.key,f.bytes.length)).toEqual(f.bytes);
  }finally{await f.close();}
 }
});

test('caller changes cannot retarget the copied review, and cancellation prevents a completed result',async()=>{
 const f=await fixture();try{
  const input=reviewed();f.control.afterAction=()=>{input[1]!.actionId=id(99);input[0]!.instruction='Changed after admission';};
  const result=await readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,input,new AbortController().signal);
  expect(result.map(value=>value.instruction)).toEqual(['Reviewed 6','Reviewed 4']);
  const controller=new AbortController();controller.abort();f.calls.length=0;
  await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),controller.signal),408);expect(f.calls).toEqual([]);
  const mid=new AbortController();f.control.afterAction=()=>mid.abort();
  await rejects(()=>readCaptureFinishInputs(f.tx,f.storage,projectId,sessionId,reviewed(),mid.signal),408);
 }finally{await f.close();}
});

test('mounted Finish refuses a missing original before writes, while exact saved POST/GET recovery never rereads it',async()=>{
 const {captureFinishRoutes}=await import('./capture-finish');
 for(const kind of ['document','demo'] as const){
  const f=await fixture();try{
   const instanceId=id(9),origin='http://localhost:3000',actorId=id(10),operationId='1ea64a2c-5564-4e83-916f-5ef9a4c67268';
   const auth={id:id(11),user_id:actorId} as import('./core').Session;
   const body={operationId,revision:1,destination:{type:'new',kind},title:'Saved capture',summary:'',
    actions:[{actionId:id(6),instruction:'Reviewed 6',altText:'Accessible 6',...(kind==='document'?{includeSourceLink:false}:{})}]};
   const proposalDigest=hash(Buffer.from(JSON.stringify({sessionId,instanceId,origin,...body})));
   const receipt={id:sessionId,instanceId,origin,projectId,organizationId:id(12),kind,state:'paused',contentId:null as string|null,
    destinationType:'new',frozenDestination:null,revision:1};
   const content={id:id(13),projectId,organizationId:id(12),kind,title:'Saved capture',generation:1,revision:1};
   let prior=false,allowWrites=false;
   const writes:string[]=[];let afterWrite=()=>{};
   const raw=async(strings:TemplateStringsArray,...values:unknown[])=>{
    const sql=strings.join('?').replace(/\s+/g,' ').trim();
    if(/^(INSERT|UPDATE|DELETE)\b/.test(sql)){
     if(!allowWrites)throw new Error('No write is allowed in missing-image/refound-result cases');
     writes.push(sql);afterWrite();
     if(sql.startsWith('INSERT INTO contents'))return [{id:content.id}];
     if(sql.startsWith('INSERT INTO audit_events'))return [{id:id(14)}];
     if(sql.startsWith('INSERT INTO content_history'))return [{id:id(15)}];
     if(sql.startsWith('UPDATE capture_sessions')){receipt.state='finished';receipt.contentId=content.id;return [{id:sessionId}];}
     return [];
    }
    if(sql.includes('pg_advisory_xact_lock'))return [];
    if(sql.includes('FROM sessions'))return [{id:auth.id}];
    if(sql.includes('FROM capture_finish_operations'))return prior?[{session_id:sessionId,content_id:content.id,proposal_digest:proposalDigest}]:[];
    if(sql.includes('FROM organizations'))return [{id:id(12)}];
    if(sql.includes('FROM organization_memberships')||sql.includes('FROM project_memberships'))return [{role:'member'}];
    if(sql.includes('FROM projects'))return sql.includes('owner_id')?[{owner_id:actorId,deleted_at:null}]:[{organization_id:id(12)}];
    if(sql.includes('FROM capture_sessions')){
     if(sql.includes('frozen_destination AS'))return [structuredClone(receipt)];
     if(sql.includes('state NOT IN'))return [{id:sessionId}];
     return [{project_id:projectId,actor_id:actorId,instance_id:instanceId,origin}];
    }
    return f.tx(strings,...values);
   };
   const tx=Object.assign(raw,{unsafe:async(sql:string)=>sql.includes('FROM contents c')?[content]:sql.includes('FROM media_assets')?[f.assets.get(id(3))!]:[{id:projectId,organizationId:id(12)}]}) as unknown as TransactionSQL;
   // Explicit rollback model; this exercises route abort gates, not PostgreSQL atomicity.
   const db={begin:async(work:(tx:TransactionSQL)=>Promise<unknown>)=>{
    const before=structuredClone(receipt),savedWrites=[...writes];
    try{return await work(tx);}catch(error){Object.assign(receipt,before);writes.splice(0,writes.length,...savedWrites);throw error;}
   }} as unknown as import('bun').SQL;
   const request=()=>new Request(`${origin}/api/extension/capture-sessions/${sessionId}/finish`,
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   f.assets.get(id(3))!.original_key=newStorageKey();
   await rejects(()=>captureFinishRoutes(db,f.storage,request(),auth,instanceId,origin),409);
   expect(f.originals).toEqual([id(3)]);f.originals.length=0;f.calls.length=0;
   prior=true;receipt.state='finished';receipt.contentId=content.id;
   const recovered=await captureFinishRoutes(db,f.storage,request(),auth,instanceId,origin);
   expect(recovered?.status).toBe(200);expect(recovered?.headers.get('Cache-Control')).toBe('no-store');
   expect(await recovered!.json()).toMatchObject({content,captureSession:{id:sessionId,state:'finished'},recovered:true});
   if(kind==='document'){
    const changed=new Request(`${origin}/api/extension/capture-sessions/${sessionId}/finish`,{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({...body,actions:body.actions.map(action=>({...action,includeSourceLink:true}))})});
    await rejects(()=>captureFinishRoutes(db,f.storage,changed,auth,instanceId,origin),409);
   }
   const status=await captureFinishRoutes(db,f.storage,new Request(`${origin}/api/extension/capture-sessions/${sessionId}/finish-operations/${operationId}`),auth,instanceId,origin);
   expect(status?.status).toBe(200);expect(await status!.json()).toMatchObject({content,captureSession:{id:sessionId,state:'finished'}});
   expect(f.originals).toEqual([]);expect(f.calls).toEqual([]);
   prior=false;receipt.state='paused';receipt.contentId=null;f.assets.get(id(3))!.original_key=f.key;allowWrites=true;
   const cancellation=new AbortController();afterWrite=()=>cancellation.abort();
   const late=new Request(`${origin}/api/extension/capture-sessions/${sessionId}/finish`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:cancellation.signal});
   await rejects(()=>captureFinishRoutes(db,f.storage,late,auth,instanceId,origin),408);
   expect(writes).toEqual([]);expect(receipt.state).toBe('paused');expect(receipt.contentId).toBeNull();
  }finally{await f.close();}
 }
});
