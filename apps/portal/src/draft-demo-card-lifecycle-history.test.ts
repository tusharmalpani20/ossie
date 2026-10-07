import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {
 ActorDraftUndo,buildBlankDraft,createId,createDemoCardScreen,decodeDraft,
 demoScreenPlacement,duplicateDemoScreen,deleteDemoScreen,restoreDeletedDemoScreen,
 type DemoCardKind,type DemoScreenOperation,type DemoScreenProposal,
} from '@ossie/shared';
import {DraftSessionHistory} from './draft-session-history';
import {DraftDemoScreenController} from './draft-demo-screen-controller';
import {api,ApiError} from './api';

const hash=async(value:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex');
function draft(doc:Y.Doc){const value=decodeDraft(Y.encodeStateAsUpdate(doc));if(value.kind!=='demo')throw Error('Expected Demo');return value;}
function prose(screen:Y.Map<unknown>){return ((screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;}
function text(screen:Y.Map<unknown>){return prose(screen).toDelta().map((part:{insert:unknown})=>{if(typeof part.insert!=='string')throw Error('Expected literal prose');return part.insert;}).join('');}
function fixture(cardKind:DemoCardKind){
 const doc=new Y.Doc({gc:false}),server=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);
 const chapterId=draft(doc).chapters[0]!.id,sourceId=createId(),sourceAction=createId();
 createDemoCardScreen(doc,sourceId,sourceAction,{cardKind,title:' Literal card ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Original body',marks:[{type:'bold'}]}]}]},action:{title:' Continue ',accessibleText:' Continue walkthrough ',style:'primary',destination:{type:'finish'}}},{chapterId,previousScreenId:null,nextScreenId:null},{});
 const root=doc.getMap('draft'),screens=root.get('screens') as Y.Map<Y.Map<unknown>>,actions=root.get('overlays') as Y.Map<Y.Map<unknown>>,actor=new ActorDraftUndo(doc),history=new DraftSessionHistory(actor,()=>{}),contentId=createId(),projectId=createId();
 let revision=1,original:DemoScreenOperation|null=null,inverseConflict=false;const calls:DemoScreenProposal[]=[];
 const status=()=>({content:{id:contentId,projectId,kind:'demo' as const,title:'Demo',generation:1,revision},draft:draft(server),stateBase64:Buffer.from(Y.encodeStateAsUpdate(server)).toString('base64')});
 const flush=async()=>{Y.applyUpdate(server,Y.encodeStateAsUpdate(doc));};
 const request=(async(path:string,body?:unknown)=>{
  if(!body)return status();const p=body as DemoScreenProposal;calls.push(structuredClone(p));let screenId=p.screenId!,screenDigest:string,duplicateSource:DemoScreenOperation['duplicateSource'];
  if(p.action==='duplicate'){
   const source=draft(server).chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.id===screenId)!;screenId=createId();const ids=source.overlays.map(()=>createId());
   const result=duplicateDemoScreen(server,screenId,source.id,ids,p.placement,{});screenDigest=await hash(JSON.stringify(result.screen));duplicateSource={screenId:source.id,screenDigest:await hash(JSON.stringify(source)),guideIds:ids};
  }else if(p.action==='delete'){
   const result=deleteDemoScreen(server,screenId,p.placement,{});screenDigest=await hash(JSON.stringify(result.screen));
  }else{
   if(inverseConflict)throw new ApiError('A collaborator changed this retained Screen.',409);
   if(!original)throw Error('Missing immutable source');expect(p.sourceOperationId).toBe(original.operationId);screenDigest=original.screenDigest;
   if(p.action==='restore')restoreDeletedDemoScreen(server,screenId,p.placement,{});else deleteDemoScreen(server,screenId,p.placement,{});
  }
  const operation:DemoScreenOperation={operationId:path.split('/').at(-1)!,action:p.action,screenId,placement:p.placement,screenDigest,sourceOperationId:p.sourceOperationId,generation:1,revision:++revision,...(duplicateSource?{duplicateSource}:{})};
  if(p.action==='delete'||p.action==='duplicate')original=structuredClone(operation);
  return {...status(),operation};
 }) as typeof api;
 const controller=new DraftDemoScreenController(contentId,1,doc,{} as never,()=>{},async()=>{},()=>true,flush,request);
 const run=(direction:'undo'|'redo')=>{const args:Parameters<DraftSessionHistory['run']>=[direction,async()=>{throw Error('Unexpected Document move');}];args[15]=(entry,direction,latest)=>controller.inverse(entry,direction,latest);return history.run(...args);};
 const editPeer=(change:(peer:Y.Doc)=>void)=>{const peer=new Y.Doc({gc:false});try{Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc));change(peer);Y.applyUpdate(doc,Y.encodeStateAsUpdate(peer),{});}finally{peer.destroy();}};
 return {doc,server,screens,actions,sourceId,sourceAction,actor,history,controller,calls,run,editPeer,refuseInverse(){inverseConflict=true;},close(){controller.destroy();history.destroy();actor.destroy();server.destroy();doc.destroy();}};
}
function parts(screen:Y.Map<unknown>,action:Y.Map<unknown>){return [screen,screen.get('body'),screen.get('title'),screen.get('overlayOrder'),action,action.get('title'),action.get('accessibleText'),action.get('destination'),action.get('rect')];}

for(const cardKind of ['welcome','finish'] as const){
 test(`${cardKind} card Duplicate controller and actor history restore the retained copy through body Undo/Redo`,async()=>{
  const f=fixture(cardKind);try{
   const source=draft(f.doc).chapters[0]!.screens[0]!,placement={chapterId:draft(f.doc).chapters[0]!.id,previousScreenId:source.id,nextScreenId:null};
   const receipt=await f.controller.duplicate(source.id,placement,1,source);f.history.confirmDemoScreen(receipt);const screen=f.screens.get(receipt.screenId)!,actionId=receipt.duplicateSource!.guideIds[0]!,action=f.actions.get(actionId)!,before=parts(screen,action);
   f.doc.transact(()=>prose(screen).insert(0,'Own '),f.actor.origin);f.actor.stopCapturing();
   f.editPeer(peer=>{const root=peer.getMap('draft'),source=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.sourceId)!;prose(source).insert(0,'Peer ');(root.get('summary') as Y.Text).insert(0,'Peer summary');});
   expect(f.history.undo.map(entry=>entry.type)).toEqual(['demoScreen','native']);
   await f.run('undo');expect(text(screen)).toBe('Original body');await f.run('undo');expect(screen.get('deleted')).toBe(true);expect(action.get('deleted')).toBe(false);
   await f.run('redo');expect(screen.get('deleted')).toBe(false);await f.run('redo');expect(text(screen)).toBe('Own Original body');parts(screen,action).forEach((part,index)=>expect(part).toBe(before[index]));expect(prose(screen).toDelta()).toContainEqual({insert:'Original body',attributes:{bold:{}}});
   expect(text(f.screens.get(f.sourceId)!)).toBe('Peer Original body');expect(draft(f.doc).summary).toBe('Peer summary');expect(f.history.unavailable).toBe('');expect(f.history.undo.map(entry=>entry.type)).toEqual(['demoScreen','native']);
   expect(f.calls.map(call=>call.action)).toEqual(['duplicate','remove','restore']);expect(f.calls[1]!.expectedOperationId).toBe(receipt.operationId);expect(f.calls[2]!.expectedOperationId).not.toBe(receipt.operationId);expect(f.calls[2]!.sourceOperationId).toBe(receipt.operationId);
   for(const key of ['assetId','altText','width','height','fit','crop'])expect(screen.has(key)).toBe(false);expect(action.get('screenId')).toBe(receipt.screenId);
  }finally{f.close();}
 });
 test(`${cardKind} card Delete controller composes with native body Undo/Redo and retains prior peer prose`,async()=>{
  const f=fixture(cardKind);try{
   const screen=f.screens.get(f.sourceId)!,action=f.actions.get(f.sourceAction)!,before=parts(screen,action);
   f.doc.transact(()=>prose(screen).insert(0,'Own '),f.actor.origin);f.actor.stopCapturing();f.editPeer(peer=>{const root=peer.getMap('draft'),source=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.sourceId)!;prose(source).insert(prose(source).length,' Peer');(root.get('summary') as Y.Text).insert(0,'Peer summary');});
   const source=draft(f.doc).chapters[0]!.screens[0]!,placement=demoScreenPlacement(draft(f.doc),source.id),receipt=await f.controller.delete(source.id,placement,1,source);f.history.confirmDemoScreen(receipt);
   expect(f.history.undo.map(entry=>entry.type)).toEqual(['native','demoScreen']);expect(screen.get('deleted')).toBe(true);
   await f.run('undo');expect(screen.get('deleted')).toBe(false);expect(text(screen)).toBe('Own Original body Peer');await f.run('undo');expect(text(screen)).toBe('Original body Peer');
   await f.run('redo');expect(text(screen)).toBe('Own Original body Peer');await f.run('redo');expect(screen.get('deleted')).toBe(true);expect(action.get('deleted')).toBe(false);parts(screen,action).forEach((part,index)=>expect(part).toBe(before[index]));
   expect(draft(f.doc).chapters[0]!.screens).toEqual([]);expect(draft(f.doc).summary).toBe('Peer summary');expect(f.history.unavailable).toBe('');expect(f.history.undo.map(entry=>entry.type)).toEqual(['native','demoScreen']);expect(f.calls.map(call=>call.action)).toEqual(['delete','restore','remove']);
   expect(f.calls[1]!.sourceOperationId).toBe(receipt.operationId);expect(f.calls[1]!.expectedOperationId).toBe(receipt.operationId);expect(f.calls[2]!.sourceOperationId).toBe(receipt.operationId);expect(f.calls[2]!.expectedOperationId).not.toBe(receipt.operationId);
  }finally{f.close();}
 });
 test(`${cardKind} hidden body native inverse is refused without consuming history or sending another operation`,async()=>{
  const f=fixture(cardKind);try{
   const screen=f.screens.get(f.sourceId)!;f.doc.transact(()=>prose(screen).insert(0,'Own '),f.actor.origin);f.actor.stopCapturing();
   const source=draft(f.doc).chapters[0]!.screens[0]!,receipt=await f.controller.delete(source.id,demoScreenPlacement(draft(f.doc),source.id),1,source);f.history.confirmDemoScreen(receipt);
   f.refuseInverse();await expect(f.run('undo')).rejects.toThrow('collaborator');expect(f.history.unavailable).toContain('remains');f.history.skip('undo');
   const item=f.history.undo.at(-1)!,bytes=Y.encodeStateAsUpdate(f.doc),managerItem=f.actor.manager.undoStack.at(-1)!;
   await f.run('undo');expect(f.history.unavailable).toContain('remains');expect(f.history.undo.at(-1)).toBe(item);expect(f.actor.manager.undoStack.at(-1)).toBe(managerItem);expect(f.history.redo).toEqual([]);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);expect(f.calls.map(call=>call.action)).toEqual(['delete','restore']);expect(screen.get('deleted')).toBe(true);
  }finally{f.close();}
 });
}
