import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId,createDemoTextNote,editDraftTextNoteSave,getDraftTextNoteSave,decodeDraft,type DemoTextNoteSaveProposal,type DemoTextNoteSaveStatus} from '@ossie/shared';
import {validateTextNoteSaveResult} from './draft-demo-text-note-save-result';
function fixture(){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:640,height:480,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const read=()=>{const d=decodeDraft(Y.encodeStateAsUpdate(doc));if(d.kind!=='demo')throw Error('Demo required');return d;},screen=read().chapters[0]!.screens[0]!,id=createId();
 createDemoTextNote(doc,id,{title:'Caption',rect:{x:.1,y:.2,width:.3,height:.4}},{screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null},{});
 const before=getDraftTextNoteSave(doc,id),after={rect:{x:.2,y:.3,width:.4,height:.5}};editDraftTextNoteSave(doc,id,after,{});const uuid=crypto.randomUUID();
 const proposal:DemoTextNoteSaveProposal={generation:1,action:'change',noteId:id,before:structuredClone(before),after:structuredClone(after),expectedRevision:3,sourceOperationId:null,expectedOperationId:null};
 const value:DemoTextNoteSaveStatus={content:{id:createId(),projectId:createId(),kind:'demo',title:'Demo',generation:1,revision:4},draft:read(),stateBase64:Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'),operation:{operationId:uuid,action:'change',noteId:id,before:structuredClone(before),after:structuredClone(after),sourceOperationId:null,generation:1,revision:4}};
 return{doc,value,attempt:{id:uuid,screenId:screen.id,proposal}};
}
test('position receipt bundles are independent copied geometry and reject any prose coupling',()=>{
 const f=fixture();try{const result=validateTextNoteSaveResult(f.value,f.attempt,1);f.value.operation!.after.rect.x=.7;f.attempt.proposal.before.rect.width=.1;expect(result.operation.after.rect.x).toBe(.2);expect(result.operation.before.rect.width).toBe(.3);expect(Object.keys(result.operation.after)).toEqual(['rect']);Object.assign(f.value.operation!.before,{body:{type:'doc',content:[]}});expect(()=>validateTextNoteSaveResult(f.value,f.attempt,1)).toThrow();}finally{f.doc.destroy();}
});
test('current encoded native Name/XML containers remain strict even though prose is outside position receipt',()=>{
 for(const kind of ['xml','name','extra','rect','projection'] as const){const f=fixture();try{const map=(f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.attempt.proposal.noteId)!;
  if(kind==='xml')map.set('body',new Y.Text('Not XML'));if(kind==='name')(map.get('title') as Y.Text).format(0,1,{bold:true});if(kind==='extra')map.set('unexpected',true);if(kind==='rect')(map.get('rect') as Y.Map<number>).set('height',-1);if(kind==='projection')f.value.draft.summary='Forged';
  f.value.stateBase64=Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');expect(()=>validateTextNoteSaveResult(f.value,f.attempt,1)).toThrow();
 }finally{f.doc.destroy();}}
});
test('historical receipt remains immutable while newer generation must supply strict current canonical/native state',()=>{
 const f=fixture();try{const next=buildCaptureDraft('demo','Current Demo','',[{assetId:createId(),width:800,height:600,instruction:'Current Guide',altText:'Image',sourceUrl:null,click:{x:.2,y:.3}}]),draft=decodeDraft(next.state);if(draft.kind!=='demo')throw Error('Demo required');
  f.value={...f.value,content:{...f.value.content,generation:2,revision:1,title:'Current Demo'},draft,stateBase64:Buffer.from(next.state).toString('base64')};expect(validateTextNoteSaveResult(f.value,f.attempt,1).operation).toEqual(f.value.operation!);f.value.draft.summary='Forged new projection';expect(()=>validateTextNoteSaveResult(f.value,f.attempt,1)).toThrow();
 }finally{f.doc.destroy();}
});
