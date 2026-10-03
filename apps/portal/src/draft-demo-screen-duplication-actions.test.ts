import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, duplicateDemoScreen, type DemoDraft, type DemoScreenPlacement } from '@ossie/shared';
import { api } from './api';
import { DraftDemoScreenController } from './draft-demo-screen-controller';
import { createDraftDemoScreenActions } from './draft-demo-screen-actions';
import { DraftSessionHistory } from './draft-session-history';
const sha = async (value:string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('');
function fixture(late=false, gate:Promise<void>|null=null) {
  const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Source',altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.7}}]).state);
  const actor=new ActorDraftUndo(doc),history=new DraftSessionHistory(actor,()=>{}),draft=decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,source=draft.chapters[0]!.screens[0]!,placement={chapterId:draft.chapters[0]!.id,previousScreenId:source.id,nextScreenId:null};
  const content={id:createId(),projectId:createId(),kind:'demo' as const,generation:1,revision:1},target=createId();let requests=0;
  let room:ReturnType<typeof getRoom>=null;
  function getRoom():{denied:boolean;stale:boolean;undo:ActorDraftUndo;history:DraftSessionHistory;demoScreens:DraftDemoScreenController}|null{return room;}
  const request=(async(path:string,body?:unknown)=>{
    requests++;
    if(!body){if(gate)await gate;return{content,draft:decodeDraft(Y.encodeStateAsUpdate(doc)),stateBase64:Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')};}
    expect(body).toEqual({generation:1,action:'duplicate',screenId:source.id,screen:null,placement,expectedRevision:1,sourceOperationId:null,expectedOperationId:null});
    const server=new Y.Doc();Y.applyUpdate(server,Y.encodeStateAsUpdate(doc));
    try{
      const guideIds=source.overlays.map(()=>createId()),copy=duplicateDemoScreen(server,target,source.id,guideIds,placement,{});
      const operation={operationId:path.split('/').at(-1)!,action:'duplicate',screenId:target,placement,screenDigest:await sha(JSON.stringify(copy.screen)),sourceOperationId:null,generation:1,revision:2,duplicateSource:{screenId:source.id,screenDigest:await sha(JSON.stringify(source)),guideIds}};
      if(late)room=null;
      return{content:{...content,revision:2},draft:decodeDraft(Y.encodeStateAsUpdate(server)),stateBase64:Buffer.from(Y.encodeStateAsUpdate(server)).toString('base64'),operation};
    }finally{server.destroy();}
  }) as typeof api;
  const controller=new DraftDemoScreenController(content.id,1,doc,{unsyncedChanges:0,flushPendingUpdates(){}} as never,()=>{},async()=>{},()=>true,async()=>{},request);
  room={denied:false,stale:false,undo:actor,history,demoScreens:controller};
  return{doc,history,controller,source,placement,target,actions:createDraftDemoScreenActions(getRoom),requests:()=>requests,destroy(){controller.destroy();history.destroy();actor.destroy();doc.destroy();}};
}
test('duplication facade freshly reviews whole source/gap and registers/selects confirmed target once',async()=>{
  const f=fixture();try{
    const review=await f.actions.reviewDemoScreenDuplication(f.source.id,f.placement);
    expect(review.screen).toEqual(f.source);expect(review.placement).toEqual(f.placement);expect(review.revision).toBe(1);
    review.screen.title='Caller proposal';
    const id=await f.actions.duplicateDemoScreen(f.source.id,f.placement,1,f.source);
    expect(id).toBe(f.target);expect(f.history.undo).toHaveLength(1);expect(f.history.undo[0]!.type).toBe('demoScreen');expect(f.requests()).toBe(3);
  }finally{f.destroy();}
});
test('unresolved Screen outcome prohibits fresh duplicate review and submission without another request',async()=>{
  const f=fixture();try{
    f.controller.view.unknown=true;
    await expect(f.actions.reviewDemoScreenDuplication(f.source.id,f.placement)).rejects.toThrow('Resolve');
    await expect(f.actions.duplicateDemoScreen(f.source.id,f.placement,1,f.source)).rejects.toThrow('Resolve');
    expect(f.requests()).toBe(0);expect(f.history.undo).toHaveLength(0);
  }finally{f.destroy();}
});
test('confirmed duplicate for a disposed facade room cannot register history or return selection',async()=>{
  const f=fixture(true);try{
    await expect(f.actions.duplicateDemoScreen(f.source.id,f.placement,1,f.source)).rejects.toThrow('Draft changed');expect(f.history.undo).toHaveLength(0);
  }finally{f.destroy();}
});

test('paused full review returns the controller-frozen gap despite caller mutation during the read',async()=>{
  let release=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;}),f=fixture(false,gate);
  try{
    const caller:DemoScreenPlacement={...f.placement},expected={...caller};
    const pending=f.actions.reviewDemoScreenDuplication(f.source.id,caller);
    caller.chapterId=createId();caller.previousScreenId=null;caller.nextScreenId=createId();release();
    const review=await pending;expect(review.placement).toEqual(expected);expect(review.screen).toEqual(f.source);
    caller.previousScreenId=createId();expect(review.placement).toEqual(expected);
  }finally{f.destroy();}
});
