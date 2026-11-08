import { legacyParagraph } from './test-legacy-body';
import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildCaptureDraft,createDemoTextNote,createId,decodeDraft,getDraftTextNoteSave,editDraftTextNoteSave,getDemoTextNoteBody} from '@ossie/shared';
import {api} from './api';
import {DraftDemoTextNoteSaveController} from './draft-demo-text-note-save-controller';
import {DraftDemoTextNoteController} from './draft-demo-text-note-controller';
import {DraftDemoCtaController} from './draft-demo-cta-controller';
import {DraftDemoCtaSaveController} from './draft-demo-cta-save-controller';
import {DraftDemoHighlightController} from './draft-demo-highlight-controller';
import {DraftDemoHighlightSaveController} from './draft-demo-highlight-save-controller';
import {createDraftDemoHighlightActions} from './draft-demo-highlight-actions';
import {DraftSessionHistory} from './draft-session-history';
import {createDraftDemoTextNoteSaveActions} from './draft-demo-text-note-save-actions';
import {createDraftDemoTextNoteActions} from './draft-demo-text-note-actions';
import {createDraftDemoCtaActions} from './draft-demo-cta-actions';
import {createDraftGuidePointActions} from './draft-guide-point-actions';
import {draftActionsUnresolved} from './draft-actions-state';
function fixture(){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:640,height:480,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const draft=(target=doc)=>{const d=decodeDraft(Y.encodeStateAsUpdate(target));if(d.kind!=='demo')throw Error('Expected Demo');return d;};
 const screen=draft().chapters[0]!.screens[0]!,id=createId(),guideId=screen.overlays[0]!.id;
 createDemoTextNote(doc,id,{title:'Caption',rect:{x:.1,y:.2,width:.3,height:.1}},{screenId:screen.id,previousOverlayId:guideId,nextOverlayId:null},{});
 const before=getDraftTextNoteSave(doc,id),after={rect:{x:.2,y:.3,width:.4,height:.2}},content={id:createId(),projectId:createId(),kind:'demo' as const,title:'Demo',generation:1,revision:3};
 const undo=new ActorDraftUndo(doc),history=new DraftSessionHistory(undo,()=>{}),copy=new Y.Doc();Y.applyUpdate(copy,Y.encodeStateAsUpdate(doc));editDraftTextNoteSave(copy,id,after,{});
 const current=()=>({content,draft:draft(),stateBase64:Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'),operation:null});
 const receipt=(uuid:string)=>({content:{...content,revision:4},draft:draft(copy),stateBase64:Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'),operation:{operationId:uuid,action:'change' as const,noteId:id,before,after,sourceOperationId:null,generation:1,revision:4}});
 return {doc,undo,history,id,guideId,screen,before,after,content,current,receipt,close(){history.destroy();undo.destroy();copy.destroy();doc.destroy();}};
}
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await new Promise(r=>setTimeout(r,1));expect(check()).toBe(true);}
for(const phase of ['pending','unknown'] as const)test(`Text note position Save ${phase} excludes actual CTA/lifecycle/native actions and honors reverse overlap`,async()=>{
 const f=fixture();let calls=0;const request=(async()=>{calls++;throw Error('Unexpected request');}) as typeof api,args=[f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request] as const;
 const demoTextNoteSaves=new DraftDemoTextNoteSaveController(...args),demoTextNotes=new DraftDemoTextNoteController(...args),demoCtas=new DraftDemoCtaController(...args),demoCtaSaves=new DraftDemoCtaSaveController(...args),demoHighlights=new DraftDemoHighlightController(...args),demoHighlightSaves=new DraftDemoHighlightSaveController(...args),room={doc:f.doc,content:f.content,denied:false,stale:false,undo:f.undo,history:f.history,demoTextNoteSaves,demoTextNotes,demoCtas,demoCtaSaves,demoHighlights,demoHighlightSaves};
 try{
  const saves=createDraftDemoTextNoteSaveActions(()=>room),life=createDraftDemoTextNoteActions(()=>room),ctas=createDraftDemoCtaActions(()=>room),highlights=createDraftDemoHighlightActions(()=>room),points=createDraftGuidePointActions(()=>room),point=points.getGuidePointReview(f.guideId)!,baseline=Y.encodeStateAsUpdate(f.doc);
  demoTextNoteSaves.view[phase]=true;expect(draftActionsUnresolved(room)).toBe(true);await expect(life.reviewDemoTextNoteDeletion(f.id)).rejects.toThrow('Resolve');await expect(ctas.reviewDemoCtaDeletion(createId())).rejects.toThrow('Resolve');await expect(highlights.reviewDemoHighlightDeletion(createId())).rejects.toThrow('Resolve');expect(()=>points.applyGuidePoint(f.guideId,point,{x:.8,y:.9})).toThrow('Resolve');expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  demoTextNoteSaves.view[phase]=false;
  for(const controller of [demoTextNotes,demoCtas,demoCtaSaves,demoHighlights,demoHighlightSaves]){controller.view[phase]=true;await expect(saves.changeDemoTextNoteSave(f.id,f.before,f.after,3)).rejects.toThrow('Resolve');controller.view[phase]=false;}
  expect(calls).toBe(0);expect(f.history.undo).toHaveLength(0);
 }finally{demoTextNoteSaves.destroy();demoTextNotes.destroy();demoCtas.destroy();demoCtaSaves.destroy();demoHighlights.destroy();demoHighlightSaves.destroy();f.close();}
});
test('lost Text note position Save acknowledgement checks exact GET once and registers original history once',async()=>{
 const f=fixture();let posts=0,gets=0,uuid='';const request=(async(path:string,body?:unknown)=>{
  if(path===`/api/contents/${f.content.id}`)return f.current();if(body){posts++;uuid=path.split('/').at(-1)!;throw Error('Lost response');}gets++;expect(path).toBe(`/api/contents/${f.content.id}/demo-text-note-save-operations/${uuid}?generation=1`);return f.receipt(uuid);
 }) as typeof api;
 const demoTextNoteSaves=new DraftDemoTextNoteSaveController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request),room={denied:false,stale:false,undo:f.undo,history:f.history,demoTextNoteSaves},actions=createDraftDemoTextNoteSaveActions(()=>room),outcome=actions.changeDemoTextNoteSave(f.id,f.before,f.after,3);
 try{await until(()=>demoTextNoteSaves.view.unknown);expect(f.history.undo).toHaveLength(0);const prose=new Y.XmlText();prose.insert(0,'Peer caption',{italic:{}});const paragraph=legacyParagraph(getDemoTextNoteBody(f.doc,f.id));if(!(paragraph instanceof Y.XmlElement))throw Error('Expected paragraph');paragraph.insert(0,[prose]);await actions.checkDemoTextNoteSave();expect(await outcome).toBe(f.id);await actions.checkDemoTextNoteSave();expect(posts).toBe(1);expect(gets).toBe(1);expect(f.history.undo).toHaveLength(1);const entry=f.history.undo[0];if(entry?.type!=='demoTextNoteSave')throw Error('Expected Text note position Save');expect(entry.save.sourceOperationId).toBe(uuid);expect(entry.save.before).toEqual(f.before);expect(entry.save.after).toEqual(f.after);expect(getDemoTextNoteBody(f.doc,f.id).toString()).toContain('Peer caption');expect(getDraftTextNoteSave(f.doc,f.id)).toEqual(f.after);}
 finally{demoTextNoteSaves.destroy();f.close();}
});
test('retired room cannot merge late Save bytes or register old actor history',async()=>{
 const f=fixture();let entered=false,retired=false,release!:()=>void;const held=new Promise<void>(done=>release=done),request=(async(path:string,body?:unknown)=>{if(!body)return f.current();entered=true;await held;return f.receipt(path.split('/').at(-1)!);}) as typeof api;
 const demoTextNoteSaves=new DraftDemoTextNoteSaveController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request,()=>{},()=>!retired),room={denied:false,stale:false,undo:f.undo,history:f.history,demoTextNoteSaves},actions=createDraftDemoTextNoteSaveActions(()=>retired?null:room),baseline=Y.encodeStateAsUpdate(f.doc),after=structuredClone(f.after),outcome=actions.changeDemoTextNoteSave(f.id,f.before,after,3).catch(e=>e);after.rect.width=.1;
 try{await until(()=>entered);retired=true;release();expect(await outcome).toBeInstanceOf(Error);expect(f.history.undo).toHaveLength(0);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);}
 finally{release();demoTextNoteSaves.destroy();f.close();}
});

test('a reviewed Note position cannot escape its replaced room',async()=>{
 const f=fixture();let entered=false,replaced=false,release!:()=>void;
 const held=new Promise<void>(done=>release=done);
 const request=(async()=>{entered=true;await held;return f.current();}) as typeof api;
 const demoTextNoteSaves=new DraftDemoTextNoteSaveController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request);
 const room={denied:false,stale:false,undo:f.undo,history:f.history,demoTextNoteSaves};
 const actions=createDraftDemoTextNoteSaveActions(()=>replaced?{...room}:room);
 const baseline=Y.encodeStateAsUpdate(f.doc),outcome=actions.reviewDemoTextNoteSave(f.id).catch(reason=>reason);
 try{await until(()=>entered);replaced=true;release();expect(await outcome).toBeInstanceOf(Error);expect(f.history.undo).toHaveLength(0);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);}
 finally{release();demoTextNoteSaves.destroy();f.close();}
});
