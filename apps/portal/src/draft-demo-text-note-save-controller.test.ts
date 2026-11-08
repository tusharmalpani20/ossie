import { legacyParagraph } from './test-legacy-body';
import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId,createDemoTextNote,createDemoScreen,removeDemoTextNote,editDraftTextNoteSave,getDraftTextNoteSave,getDemoTextNoteBody,decodeDraft,type DemoTextNoteSave,type DemoTextNoteSaveProposal} from '@ossie/shared';
import {api,ApiError} from './api';
import {DraftDemoTextNoteSaveController} from './draft-demo-text-note-save-controller';
function fixture(){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const read=(target=doc)=>{const d=decodeDraft(Y.encodeStateAsUpdate(target));if(d.kind!=='demo')throw Error('Demo required');return d;};
 const screen=read().chapters[0]!.screens[0]!,id=createId(),placement={screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null};
 createDemoTextNote(doc,id,{title:'Original caption',rect:{x:.1,y:.2,width:.3,height:.4}},placement,{});
 const text=new Y.XmlText();text.insert(0,'Original prose',{bold:{}});legacyParagraph(getDemoTextNoteBody(doc,id)).insert(0,[text]);
 const content={id:createId(),projectId:createId(),kind:'demo' as const,title:'Demo',revision:3,generation:1},before=getDraftTextNoteSave(doc,id),after:DemoTextNoteSave={rect:{x:.2,y:.3,width:.4,height:.5}};
 const copy=new Y.Doc();Y.applyUpdate(copy,Y.encodeStateAsUpdate(doc));editDraftTextNoteSave(copy,id,after,{});
 const current=()=>({content:{...content},draft:read()});
 const saved=(uuid:string,target=copy,revision=4)=>({content:{...content,revision},draft:read(target),stateBase64:Buffer.from(Y.encodeStateAsUpdate(target)).toString('base64'),operation:{operationId:uuid,action:'change' as const,noteId:id,before:structuredClone(before),after:structuredClone(after),sourceOperationId:null,generation:1,revision:4}});
 return{doc,copy,read,screen,id,placement,content,before,after,current,saved,close(){doc.destroy();copy.destroy();}};
}
type Options={flush?:()=>Promise<void>;live?:()=>boolean;older?:()=>void;denied?:()=>void;authority?:()=>Promise<void>};
const controller=(f:ReturnType<typeof fixture>,request:typeof api,o:Options={})=>new DraftDemoTextNoteSaveController(f.content.id,1,f.doc,{} as never,()=>{},o.authority??(async()=>{}),()=>true,o.flush??(async()=>{}),request,o.denied??(()=>{}),o.live??(()=>true),o.older??(()=>{}));
async function until(condition:()=>boolean){for(let i=0;i<100&&!condition();i++)await new Promise(r=>setTimeout(r,1));expect(condition()).toBe(true);}
test('position Save freezes rect-only proposal, preserves later peer Name/XML and settles original uncertain Promise by one exact GET',async()=>{
 const f=fixture(),calls:{path:string;body?:unknown}[]=[],before=structuredClone(f.before),after=structuredClone(f.after);
 const native=(f.copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!;
 const name=native.get('title') as Y.Text;name.delete(0,name.length);name.insert(0,' Peer caption ');
 const text=(getDemoTextNoteBody(f.copy,f.id).get(0) as Y.XmlElement).get(0) as Y.XmlText;text.format(0,text.length,{bold:null,italic:{}});text.insert(text.length,' retained');
 let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const request=(async(path:string,body?:unknown)=>{calls.push({path,body:structuredClone(body)});if(body)throw Error('Lost acknowledgement');return path.includes('save-operations')?f.saved(path.split('/').at(-1)!.split('?')[0]!,f.copy,6):f.current();}) as typeof api;
 const c=controller(f,request,{flush:()=>gate});let settled=0;const pending=c.change(f.id,before,after,3).then(result=>{settled++;return result;});before.rect.x=.9;after.rect.width=.01;release();
 try{await until(()=>c.view.unknown);expect(settled).toBe(0);await c.check();const receipt=await pending;await c.check();
  expect(calls.filter(call=>call.body)).toHaveLength(1);expect(calls[2]!.path).toBe(`${calls[1]!.path}?generation=1`);expect((calls[1]!.body as DemoTextNoteSaveProposal).after).toEqual(f.after);expect(Object.keys(receipt.after)).toEqual(['rect']);expect(settled).toBe(1);
  const note=f.read().chapters[0]!.screens[0]!.overlays.find(note=>note.id===f.id)!;if(note.type!=='text')throw Error('Note required');expect(note.title).toBe(' Peer caption ');expect(note.body).toMatchObject({content:[{content:[{text:'Original prose retained',marks:[{type:'italic'}]}]}]});expect(note.rect).toEqual(f.after.rect);
 }finally{c.destroy();f.close();}
});
test('forward preflight requires current reviewed revision and exact rectangle, and rejects no-op/name coupling before POST',async()=>{
 for(const kind of ['revision','before','no-op','label'] as const){const f=fixture();let posts=0;const request=(async(_path:string,body?:unknown)=>{if(body){posts++;throw Error('Unexpected POST');}return f.current();}) as typeof api,c=controller(f,request);
  const before=structuredClone(f.before),after=structuredClone(f.after);if(kind==='before')before.rect.x=.15;if(kind==='label')Object.assign(after,{title:'Do not couple prose'});
  try{if(kind==='label')expect(()=>c.change(f.id,before,after,3)).toThrow();else await expect(c.change(f.id,before,kind==='no-op'?f.before:after,kind==='revision'?2:3)).rejects.toThrow();expect(posts).toBe(0);expect(c.view.pending).toBe(false);expect(c.view.unknown).toBe(false);}finally{c.destroy();f.close();}
 }
});
test('receipt scope, literal rectangles and current native/canonical state fail closed without merge',async()=>{
 const corruptions:((value:ReturnType<ReturnType<typeof fixture>['saved']>,f:ReturnType<typeof fixture>)=>void)[]=[
  value=>value.operation.operationId=crypto.randomUUID(),value=>Reflect.set(value.operation,'sourceOperationId',crypto.randomUUID()),value=>Reflect.set(value.operation,'title','extra'),value=>value.operation.after.rect.x=.05,value=>value.operation.revision=5,value=>value.content.projectId=createId(),value=>value.content.title='Wrong title',value=>value.draft.summary='Forged',value=>value.stateBase64='AAAA',
  (value,f)=>{const map=(f.copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!;map.set('rect',new Uint8Array([1,2]));value.stateBase64=Buffer.from(Y.encodeStateAsUpdate(f.copy)).toString('base64');}
 ];
 for(const corrupt of corruptions){const f=fixture(),bytes=Y.encodeStateAsUpdate(f.doc),request=(async(path:string,body?:unknown)=>{if(!body)return f.current();const value=f.saved(path.split('/').at(-1)!);corrupt(value,f);return value;}) as typeof api,c=controller(f,request),pending=c.change(f.id,f.before,f.after,3).catch(e=>e);
  try{await until(()=>c.view.unknown);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);}finally{c.destroy();await pending;f.close();}
 }
});
test('same-generation later hidden Note may confirm, but exact-revision hidden or changed native Screen owner cannot',async()=>{
 for(const kind of ['later-hidden','exact-hidden','wrong-owner'] as const){const f=fixture();removeDemoTextNote(f.copy,f.id,f.placement,{});
  if(kind==='wrong-owner'){const other=createId();createDemoScreen(f.copy,other,{assetId:createId(),title:'Other',altText:'Other'},800,600,{chapterId:f.read().chapters[0]!.id,previousScreenId:f.screen.id,nextScreenId:null},{});(f.copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!.set('screenId',other);}
  const request=(async(path:string,body?:unknown)=>body?f.saved(path.split('/').at(-1)!,f.copy,kind==='exact-hidden'?4:6):f.current()) as typeof api,c=controller(f,request),pending=c.change(f.id,f.before,f.after,3).catch(e=>e);
  try{if(kind==='later-hidden'){expect((await pending).revision).toBe(4);expect(f.read().chapters[0]!.screens[0]!.overlays.some(note=>note.id===f.id)).toBe(false);}else{await until(()=>c.view.unknown);}}finally{c.destroy();await pending;f.close();}
 }
});
test('fresh review clones full Note rich body and rect-only bundle after flush; Guide cannot be reviewed',async()=>{
 const f=fixture(),current=f.current(),order:string[]=[],request=(async()=>{order.push('read');return current;}) as typeof api,c=controller(f,request,{flush:async()=>{order.push('flush');}});
 try{const review=await c.review(f.id);expect(order).toEqual(['flush','read']);expect(Object.keys(review.before)).toEqual(['rect']);review.before.rect.x=.8;review.note.title='Caller';review.note.body.content=[];review.draft.title='Caller';expect(current.draft.title).toBe('Demo');expect(getDraftTextNoteSave(f.doc,f.id)).toEqual(f.before);await expect(c.review(f.screen.overlays[0]!.id)).rejects.toThrow('no longer available');}finally{c.destroy();f.close();}
});
test('absence releases uncertain outcome without resend; definite unauthorized failure notifies once',async()=>{
 for(const denied of [false,true]){const f=fixture();let posts=0,notifications=0;const request=(async(path:string,body?:unknown)=>{if(body){posts++;if(denied)throw new ApiError('Unauthorized',401);throw Error('Lost');}return path.includes('save-operations')?{...f.current(),operation:null,stateBase64:Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64')}:f.current();}) as typeof api,c=controller(f,request,{denied:()=>notifications++}),pending=c.change(f.id,f.before,f.after,3).catch(e=>e);
  try{if(!denied){await until(()=>c.view.unknown);await c.check();}expect(await pending).toBeInstanceOf(Error);expect(posts).toBe(1);expect(notifications).toBe(denied?1:0);expect(c.view.unknown).toBe(false);}finally{c.destroy();f.close();}
 }
});
test('destroyed, retired and newer-generation outcomes cannot merge or register old Save history',async()=>{
 for(const kind of ['destroy','retired','generation'] as const){const f=fixture(),bytes=Y.encodeStateAsUpdate(f.doc);let uuid='',live=true,fenced=0,release!:(value:unknown)=>void;const gate=new Promise(resolve=>release=resolve),request=(async(path:string,body?:unknown)=>{if(body){uuid=path.split('/').at(-1)!;return gate;}return f.current();}) as typeof api,c=controller(f,request,{live:()=>live,older:()=>fenced++}),pending=c.change(f.id,f.before,f.after,3).catch(e=>e);
  try{await until(()=>!!uuid);if(kind==='destroy')c.destroy();if(kind==='retired')live=false;const value=f.saved(uuid);if(kind==='generation')value.content={...value.content,generation:2,revision:1};release(value);expect(await pending).toBeInstanceOf(Error);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);if(kind==='generation')expect(fenced).toBeGreaterThan(0);}finally{c.destroy();f.close();}
 }
});
test('inverse freezes original orientation/source and latest own UUID before async flush',async()=>{
 const f=fixture(),source=crypto.randomUUID(),latest=crypto.randomUUID(),entry={operationId:source,action:'change' as const,noteId:f.id,before:structuredClone(f.before),after:structuredClone(f.after),sourceOperationId:source,generation:1,revision:4};let sent:DemoTextNoteSaveProposal|undefined,release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const request=(async(path:string,body?:unknown)=>{if(!body)return f.current();sent=body as DemoTextNoteSaveProposal;return{...f.saved(path.split('/').at(-1)!,f.doc),operation:{operationId:path.split('/').at(-1)!,action:'undo',noteId:f.id,before:f.after,after:f.before,sourceOperationId:source,generation:1,revision:4}};}) as typeof api,c=controller(f,request,{flush:()=>gate}),pending=c.inverse(entry,'undo',latest);entry.sourceOperationId=crypto.randomUUID();entry.before.rect.x=.9;entry.after.rect.width=.01;release();
 try{expect((await pending).action).toBe('undo');expect(sent).toEqual({generation:1,action:'undo',noteId:f.id,before:f.after,after:f.before,expectedRevision:null,sourceOperationId:source,expectedOperationId:latest});}finally{c.destroy();f.close();}
});
