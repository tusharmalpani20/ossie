import { legacyParagraph } from './test-legacy-body';
import {expect,spyOn,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildCaptureDraft,createDemoTextNote,createId,decodeDraft,demoTextNoteRecords,getDemoTextNoteBody,getDraftTextNoteSave,type DemoDraft} from '@ossie/shared';
import {api,ApiError} from './api';
import {DraftDemoTextNoteSaveController} from './draft-demo-text-note-save-controller';
import {createDraftDemoTextNoteSaveActions} from './draft-demo-text-note-save-actions';
import {DraftSessionHistory} from './draft-session-history';
import {generationOperationView} from './draft-generation-operation-view';

function fixture(title='Original position Demo'){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildCaptureDraft('demo',title,'Position Summary',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const screen=read(doc).chapters[0]!.screens[0]!,id=createId();createDemoTextNote(doc,id,{title:'Caption remains native',rect:{x:.1,y:.2,width:.3,height:.4}},{screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null},{});
 const body=getDemoTextNoteBody(doc,id),paragraph=legacyParagraph(body);if(!(paragraph instanceof Y.XmlElement))throw Error('Paragraph required');
 const words=new Y.XmlText();words.insert(0,'Rich peer-preserved caption',{italic:{}});paragraph.insert(0,[words]);
 const overlays=doc.getMap('draft').get('overlays');if(!(overlays instanceof Y.Map))throw Error('Overlays required');
 const native=overlays.get(id);if(!(native instanceof Y.Map))throw Error('Note required');
 return {doc,id,screenId:screen.id,body,paragraph,words,native,title:native.get('title'),rect:native.get('rect'),note:demoTextNoteRecords(doc)[0]!.note,before:getDraftTextNoteSave(doc,id),after:{rect:{x:.2,y:.3,width:.4,height:.2}}};
}
function read(doc:Y.Doc):DemoDraft{const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Demo required');return draft;}
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await new Promise(resolve=>setTimeout(resolve,1));expect(check()).toBe(true);}
const fallback={pending:false,unknown:false,conflict:false,error:''};

for(const phase of ['pending','unknown'] as const)test(`Note position ${phase} retirement preserves exact original recovery without old geometry/prose/history merge`,async()=>{
 const original=fixture(),restored=fixture('Restored position Demo'),actor=new ActorDraftUndo(original.doc),history=new DraftSessionHistory(actor,()=>{}),baseline=Y.encodeStateAsUpdate(original.doc);
 const content={id:createId(),projectId:createId(),kind:'demo' as const,title:read(original.doc).title,generation:1,revision:3};
 let posts=0,gets=0,uuid='',release=()=>{},older=false,settled=false;
 const request=(async(path:string,body?:unknown)=>{
  if(path===`/api/contents/${content.id}`)return {content,draft:read(original.doc)};
  if(body){posts++;uuid=path.split('/').at(-1)!;expect(body).toEqual({generation:1,action:'change',noteId:original.id,before:original.before,after:original.after,expectedRevision:3,sourceOperationId:null,expectedOperationId:null});await new Promise<void>(resolve=>release=resolve);throw new ApiError('Lost position acknowledgement');}
  gets++;expect(path).toBe(`/api/contents/${content.id}/demo-text-note-save-operations/${uuid}?generation=1`);
  return {content:{...content,title:read(restored.doc).title,generation:2,revision:1},draft:read(restored.doc),stateBase64:Buffer.from(Y.encodeStateAsUpdate(restored.doc)).toString('base64'),operation:{operationId:uuid,action:'change',noteId:original.id,before:original.before,after:original.after,sourceOperationId:null,generation:1,revision:4}};
 }) as typeof api;
 const controller=new DraftDemoTextNoteSaveController(content.id,1,original.doc,{} as never,()=>{},async()=>{throw Error('Authority temporarily unavailable');},()=>true,async()=>{},request,()=>{},()=>!older,()=>{older=true;}),destroy=spyOn(controller,'destroy'),room={denied:false,stale:false,undo:actor,history,demoTextNoteSaves:controller},actions=createDraftDemoTextNoteSaveActions(()=>room);
 const proposed=structuredClone(original.after),outcome=actions.changeDemoTextNoteSave(original.id,original.before,proposed,3).catch(reason=>reason).finally(()=>{settled=true;});
 proposed.rect.x=0;
 try{
  await until(()=>posts===1);if(phase==='unknown'){release();await until(()=>controller.view.unknown);}
  expect(generationOperationView(controller,fallback,true)[phase]).toBe(true);expect(destroy).not.toHaveBeenCalled();expect(settled).toBe(false);room.stale=true;
  if(phase==='pending'){release();await until(()=>controller.view.unknown);}
  await actions.checkDemoTextNoteSave();expect((await outcome).message).toContain('earlier Draft');expect(older).toBe(true);expect(posts).toBe(1);expect(gets).toBe(1);
  expect(Y.encodeStateAsUpdate(original.doc)).toEqual(baseline);expect(getDraftTextNoteSave(original.doc,original.id)).toEqual({rect:{x:.1,y:.2,width:.3,height:.4}});expect(demoTextNoteRecords(original.doc)[0]!.note).toEqual(original.note);expect(demoTextNoteRecords(original.doc)[0]!.deleted).toBe(false);
  expect(getDemoTextNoteBody(original.doc,original.id)).toBe(original.body);expect(original.body.get(0)).toBe(original.paragraph);expect(original.paragraph.get(0)).toBe(original.words);expect(original.native.get('title')).toBe(original.title);expect(original.native.get('rect')).toBe(original.rect);
  expect(read(original.doc).chapters[0]!.screens[0]!.id).toBe(original.screenId);expect(read(original.doc).title).toBe('Original position Demo');expect(history.undo).toHaveLength(0);expect(history.redo).toHaveLength(0);expect(destroy).not.toHaveBeenCalled();
  generationOperationView(controller,fallback,true);expect(destroy).toHaveBeenCalledTimes(1);await actions.checkDemoTextNoteSave();expect(gets).toBe(1);
 }finally{release();controller.destroy();await outcome;destroy.mockRestore();history.destroy();actor.destroy();original.doc.destroy();restored.doc.destroy();}
});
