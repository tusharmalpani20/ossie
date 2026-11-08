import { legacyParagraph } from './test-legacy-body';
import {expect,spyOn,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildCaptureDraft,canonicalInitialDemoTextNote,createDemoTextNote,createId,decodeDraft,demoTextNoteRecords,getDemoTextNoteBody,type DemoDraft,type DemoTextNoteOperation} from '@ossie/shared';
import {api,ApiError} from './api';
import {DraftDemoTextNoteController} from './draft-demo-text-note-controller';
import {createDraftDemoTextNoteActions} from './draft-demo-text-note-actions';
import {demoTextNoteDigest} from './draft-demo-text-note-result';
import {DraftSessionHistory} from './draft-session-history';
import {generationOperationView} from './draft-generation-operation-view';

function fixture(title='Original Demo'){
 const doc=new Y.Doc({gc:false});
 Y.applyUpdate(doc,buildCaptureDraft('demo',title,'Retained Summary',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const draft=read(doc),screen=draft.chapters[0]!.screens[0]!,id=createId();
 const gap={screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null};
 const input={title:'Website review',rect:{x:.2,y:.3,width:.4,height:.1}};
 createDemoTextNote(doc,id,input,gap,{});
 const overlays=doc.getMap('draft').get('overlays');if(!(overlays instanceof Y.Map))throw Error('Overlays required');
 const native=overlays.get(id);if(!(native instanceof Y.Map))throw Error('Native Note required');
 const body=getDemoTextNoteBody(doc,id),paragraph=legacyParagraph(body);if(!(paragraph instanceof Y.XmlElement))throw Error('Paragraph required');
 const words=new Y.XmlText();words.insert(0,'Exact retained prose',{bold:{}});paragraph.insert(0,[words]);
 const name=native.get('title');if(!(name instanceof Y.Text))throw Error('Name required');name.insert(0,'  ');
 return {doc,id,gap,input,native,body,paragraph,words,name,rect:native.get('rect'),note:demoTextNoteRecords(doc)[0]!.note};
}
function read(doc:Y.Doc):DemoDraft{const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Demo required');return draft;}
function encoded(doc:Y.Doc){return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');}
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await new Promise(resolve=>setTimeout(resolve,1));expect(check()).toBe(true);}
const fallback={pending:false,unknown:false,conflict:false,error:''};

for(const phase of ['pending','unknown'] as const)test(`rich Note Delete ${phase} retirement retains its original UUID until recovery, then disposes without old merge/history`,async()=>{
 const original=fixture(),restored=fixture('Restored Demo'),before=Y.encodeStateAsUpdate(original.doc),actor=new ActorDraftUndo(original.doc),history=new DraftSessionHistory(actor,()=>{});
 const content={id:createId(),projectId:createId(),kind:'demo' as const,title:read(original.doc).title,generation:1,revision:3};
 const digest=await demoTextNoteDigest(JSON.stringify(original.note));
 let posts=0,gets=0,uuid='',release=()=>{},older=false,settled=false;
 const request=(async(path:string,body?:unknown)=>{
  if(path===`/api/contents/${content.id}`)return {content,draft:read(original.doc)};
  if(body){posts++;uuid=path.split('/').at(-1)!;expect(body).toMatchObject({action:'delete',noteId:original.id,note:null,placement:original.gap,expectedRevision:3});await new Promise<void>(resolve=>release=resolve);throw new ApiError('Lost acknowledgement');}
  gets++;expect(path).toBe(`/api/contents/${content.id}/demo-text-note-operations/${uuid}?generation=1`);
  return {content:{...content,title:read(restored.doc).title,generation:2,revision:1},draft:read(restored.doc),stateBase64:encoded(restored.doc),operation:{operationId:uuid,action:'delete',noteId:original.id,placement:original.gap,noteDigest:digest,sourceOperationId:null,generation:1,revision:4}};
 }) as typeof api;
 const controller=new DraftDemoTextNoteController(content.id,1,original.doc,{} as never,()=>{},async()=>{throw Error('Authority temporarily unavailable');},()=>true,async()=>{},request,()=>{},()=>!older,()=>{older=true;});
 const destroy=spyOn(controller,'destroy'),room={denied:false,stale:false,undo:actor,history,demoTextNotes:controller},actions=createDraftDemoTextNoteActions(()=>room);
 const outcome=actions.deleteDemoTextNote(original.id,original.gap,3,original.note).catch(reason=>reason).finally(()=>{settled=true;});
 try{
  await until(()=>posts===1);
  if(phase==='unknown'){release();await until(()=>controller.view.unknown);}
  expect(generationOperationView(controller,fallback,true)[phase]).toBe(true);expect(destroy).not.toHaveBeenCalled();expect(settled).toBe(false);
  room.stale=true;
  if(phase==='pending'){release();await until(()=>controller.view.unknown);}
  await actions.checkDemoTextNote();expect((await outcome).message).toContain('earlier Draft');
  expect(older).toBe(true);expect(posts).toBe(1);expect(gets).toBe(1);expect(history.undo).toHaveLength(0);expect(history.redo).toHaveLength(0);
  expect(Y.encodeStateAsUpdate(original.doc)).toEqual(before);expect(demoTextNoteRecords(original.doc)[0]!.deleted).toBe(false);expect(demoTextNoteRecords(original.doc)[0]!.note).toEqual(original.note);
  expect(getDemoTextNoteBody(original.doc,original.id)).toBe(original.body);expect(original.body.get(0)).toBe(original.paragraph);expect(original.paragraph.get(0)).toBe(original.words);expect(original.native.get('title')).toBe(original.name);expect(original.native.get('rect')).toBe(original.rect);
  expect(read(original.doc).title).toBe('Original Demo');expect(read(original.doc).chapters[0]!.screens[0]!.id).toBe(original.gap.screenId);expect(destroy).not.toHaveBeenCalled();
  generationOperationView(controller,fallback,true);expect(destroy).toHaveBeenCalledTimes(1);await actions.checkDemoTextNote();expect(gets).toBe(1);
 }finally{release();controller.destroy();await outcome;destroy.mockRestore();history.destroy();actor.destroy();original.doc.destroy();restored.doc.destroy();}
});

test('new generation fences Note Create synchronously before asynchronous initial rich-payload digest',async()=>{
 const original=fixture(),restored=fixture('Restored Demo'),newId=createId(),screen=read(original.doc).chapters[0]!.screens[0]!,gap={screenId:screen.id,previousOverlayId:original.id,nextOverlayId:null},input={title:'New caption',rect:{x:.1,y:.1,width:.3,height:.2}};
 const digestBytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalInitialDemoTextNote(newId,input))),digest=Buffer.from(digestBytes).toString('hex'),before=Y.encodeStateAsUpdate(original.doc);
 const content={id:createId(),projectId:createId(),kind:'demo' as const,title:read(original.doc).title,generation:1,revision:3};
 let older=false,hashing=false,release=(_bytes:ArrayBuffer)=>{};
 const request=(async(path:string,body?:unknown)=>body?{content:{...content,title:read(restored.doc).title,generation:2,revision:1},draft:read(restored.doc),stateBase64:encoded(restored.doc),operation:{operationId:path.split('/').at(-1)!,action:'create',noteId:newId,placement:gap,noteDigest:digest,sourceOperationId:null,generation:1,revision:4} satisfies DemoTextNoteOperation}:{content,draft:read(original.doc)}) as typeof api;
 const actor=new ActorDraftUndo(original.doc),history=new DraftSessionHistory(actor,()=>{}),controller=new DraftDemoTextNoteController(content.id,1,original.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request,()=>{},()=>true,()=>{older=true;}),room={denied:false,stale:false,undo:actor,history,demoTextNotes:controller},actions=createDraftDemoTextNoteActions(()=>room);
 const spy=spyOn(crypto.subtle,'digest').mockImplementation(()=>{hashing=true;return new Promise<ArrayBuffer>(resolve=>release=resolve);});
 const outcome=actions.createDemoTextNote(input,gap,3).catch(reason=>reason);
 try{await until(()=>hashing);expect(older).toBe(true);expect(history.undo).toHaveLength(0);expect(Y.encodeStateAsUpdate(original.doc)).toEqual(before);release(digestBytes);expect((await outcome).message).toContain('earlier Draft');expect(history.undo).toHaveLength(0);expect(demoTextNoteRecords(original.doc)).toHaveLength(1);}
 finally{spy.mockRestore();release(digestBytes);controller.destroy();await outcome;history.destroy();actor.destroy();original.doc.destroy();restored.doc.destroy();}
});
