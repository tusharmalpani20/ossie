import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildCaptureDraft,createDemoHighlight,createId,decodeDraft,getDraftHighlightSave,editDraftHighlightSave} from '@ossie/shared';
import {api} from './api';
import {DraftDemoHighlightSaveController} from './draft-demo-highlight-save-controller';
import {DraftDemoHighlightController} from './draft-demo-highlight-controller';
import {DraftDemoCtaController} from './draft-demo-cta-controller';
import {DraftDemoCtaSaveController} from './draft-demo-cta-save-controller';
import {DraftSessionHistory} from './draft-session-history';
import {createDraftDemoHighlightSaveActions} from './draft-demo-highlight-save-actions';
import {createDraftDemoHighlightActions} from './draft-demo-highlight-actions';
import {createDraftDemoCtaActions} from './draft-demo-cta-actions';
import {createDraftGuidePointActions} from './draft-guide-point-actions';
import {draftActionsUnresolved} from './draft-actions-state';
function fixture(){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:640,height:480,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const draft=(target=doc)=>{const d=decodeDraft(Y.encodeStateAsUpdate(target));if(d.kind!=='demo')throw Error('Expected Demo');return d;};
 const screen=draft().chapters[0]!.screens[0]!,id=createId(),guideId=screen.overlays[0]!.id;
 createDemoHighlight(doc,id,{title:'Target',tooltip:'Target tooltip',rect:{x:.1,y:.2,width:.3,height:.1},style:'outline',intensity:'medium',color:'primary'},{screenId:screen.id,previousOverlayId:guideId,nextOverlayId:null},{});
 const before=getDraftHighlightSave(doc,id),after={...before,title:'Changed target',tooltip:'Changed tooltip',rect:{x:.2,y:.3,width:.4,height:.2},style:'scrim' as const,intensity:'high' as const,color:'highlight' as const},content={id:createId(),projectId:createId(),kind:'demo' as const,title:'Demo',generation:1,revision:3};
 const undo=new ActorDraftUndo(doc),history=new DraftSessionHistory(undo,()=>{}),copy=new Y.Doc();Y.applyUpdate(copy,Y.encodeStateAsUpdate(doc));editDraftHighlightSave(copy,id,after,{});
 const current=()=>({content,draft:draft(),stateBase64:Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'),operation:null});
 const receipt=(uuid:string)=>({content:{...content,revision:4},draft:draft(copy),stateBase64:Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'),operation:{operationId:uuid,action:'change' as const,highlightId:id,before,after,sourceOperationId:null,generation:1,revision:4}});
 return {doc,undo,history,id,guideId,screen,before,after,content,current,receipt,close(){history.destroy();undo.destroy();copy.destroy();doc.destroy();}};
}
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await new Promise(r=>setTimeout(r,1));expect(check()).toBe(true);}
for(const phase of ['pending','unknown'] as const)test(`Highlight Save ${phase} excludes actual CTA/lifecycle/native actions and honors reverse overlap`,async()=>{
 const f=fixture();let calls=0;const request=(async()=>{calls++;throw Error('Unexpected request');}) as typeof api,args=[f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request] as const;
 const demoHighlightSaves=new DraftDemoHighlightSaveController(...args),demoHighlights=new DraftDemoHighlightController(...args),demoCtas=new DraftDemoCtaController(...args),demoCtaSaves=new DraftDemoCtaSaveController(...args),room={doc:f.doc,content:f.content,denied:false,stale:false,undo:f.undo,history:f.history,demoHighlightSaves,demoHighlights,demoCtas,demoCtaSaves};
 try{
  const saves=createDraftDemoHighlightSaveActions(()=>room),life=createDraftDemoHighlightActions(()=>room),ctas=createDraftDemoCtaActions(()=>room),points=createDraftGuidePointActions(()=>room),point=points.getGuidePointReview(f.guideId)!,baseline=Y.encodeStateAsUpdate(f.doc);
  demoHighlightSaves.view[phase]=true;expect(draftActionsUnresolved(room)).toBe(true);await expect(life.reviewDemoHighlightDeletion(f.id)).rejects.toThrow('Resolve');await expect(ctas.reviewDemoCtaDeletion(createId())).rejects.toThrow('Resolve');expect(()=>points.applyGuidePoint(f.guideId,point,{x:.8,y:.9})).toThrow('Resolve');expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
  demoHighlightSaves.view[phase]=false;
  for(const controller of [demoHighlights,demoCtas,demoCtaSaves]){controller.view[phase]=true;await expect(saves.changeDemoHighlightSave(f.id,f.before,f.after,3)).rejects.toThrow('Resolve');controller.view[phase]=false;}
  expect(calls).toBe(0);expect(f.history.undo).toHaveLength(0);
 }finally{demoHighlightSaves.destroy();demoHighlights.destroy();demoCtas.destroy();demoCtaSaves.destroy();f.close();}
});
test('lost Highlight Save acknowledgement checks exact GET once and registers original history once',async()=>{
 const f=fixture();let posts=0,gets=0,uuid='';const request=(async(path:string,body?:unknown)=>{
  if(path===`/api/contents/${f.content.id}`)return f.current();if(body){posts++;uuid=path.split('/').at(-1)!;throw Error('Lost response');}gets++;expect(path).toBe(`/api/contents/${f.content.id}/demo-highlight-save-operations/${uuid}?generation=1`);return f.receipt(uuid);
 }) as typeof api;
 const demoHighlightSaves=new DraftDemoHighlightSaveController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request),room={denied:false,stale:false,undo:f.undo,history:f.history,demoHighlightSaves},actions=createDraftDemoHighlightSaveActions(()=>room),outcome=actions.changeDemoHighlightSave(f.id,f.before,f.after,3);
 try{await until(()=>demoHighlightSaves.view.unknown);expect(f.history.undo).toHaveLength(0);await actions.checkDemoHighlightSave();expect(await outcome).toBe(f.id);await actions.checkDemoHighlightSave();expect(posts).toBe(1);expect(gets).toBe(1);expect(f.history.undo).toHaveLength(1);const entry=f.history.undo[0];if(entry?.type!=='demoHighlightSave')throw Error('Expected Highlight Save');expect(entry.save.sourceOperationId).toBe(uuid);expect(entry.save.before).toEqual(f.before);expect(entry.save.after).toEqual(f.after);}
 finally{demoHighlightSaves.destroy();f.close();}
});
test('retired room cannot merge late Save bytes or register old actor history',async()=>{
 const f=fixture();let entered=false,retired=false,release!:()=>void;const held=new Promise<void>(done=>release=done),request=(async(path:string,body?:unknown)=>{if(!body)return f.current();entered=true;await held;return f.receipt(path.split('/').at(-1)!);}) as typeof api;
 const demoHighlightSaves=new DraftDemoHighlightSaveController(f.content.id,1,f.doc,{} as never,()=>{},async()=>{},()=>true,async()=>{},request,()=>{},()=>!retired),room={denied:false,stale:false,undo:f.undo,history:f.history,demoHighlightSaves},actions=createDraftDemoHighlightSaveActions(()=>retired?null:room),baseline=Y.encodeStateAsUpdate(f.doc),after=structuredClone(f.after),outcome=actions.changeDemoHighlightSave(f.id,f.before,after,3).catch(e=>e);after.title='Caller mutation';after.rect.width=.1;
 try{await until(()=>entered);retired=true;release();expect(await outcome).toBeInstanceOf(Error);expect(f.history.undo).toHaveLength(0);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);}
 finally{release();demoHighlightSaves.destroy();f.close();}
});
