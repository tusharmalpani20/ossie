import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,buildCaptureDraft,createId,decodeDraft,canonicalDemoScreenProposal,createDemoCardScreen,initialDemoCard,createDemoCardNative,canonicalInitialDemoCard,removeDemoScreen,restoreDemoScreen,createDemoScreen,createDemoCta,DRAFT_MAX_STATE_BYTES,type DemoScreenProposal} from './index';
import type {DemoCardInput} from './demo-card-model';
const input:DemoCardInput={cardKind:'finish',title:' Finished ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Your walkthrough is complete.'}]}]},action:{title:' Finish ',accessibleText:' Finish walkthrough ',style:'primary',destination:{type:'finish'}}};
function blank(){const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);return doc;}
function placement(doc:Y.Doc){const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Expected Demo');const chapter=draft.chapters[0]!;return {chapterId:chapter.id,previousScreenId:chapter.screens.at(-1)?.id??null,nextScreenId:null};}
test('create proposal accepts literal card input and preserves legacy screenshot bytes',()=>{
 const doc=blank();try{
 const proposal:DemoScreenProposal & {contentId:string}={contentId:createId(),generation:1,action:'create',screenId:null,screen:null,placement:placement(doc),expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
 const card={...proposal,screen:input};
 expect(JSON.parse(canonicalDemoScreenProposal(card)).screen).toEqual(input);
 const screenshot={...proposal,screen:{assetId:createId(),title:' Screen ',altText:' Image '}};
 expect(canonicalDemoScreenProposal(screenshot)).toBe(JSON.stringify({...screenshot,screen:{assetId:screenshot.screen.assetId,title:'Screen',altText:'Image'}}));
 for(const patch of [{assetId:createId()},{cardKind:'other'},{action:{...input.action,destination:{type:'next'}}},{width:100}])expect(()=>canonicalDemoScreenProposal({...card,screen:{...input,...patch}} as typeof proposal)).toThrow();
 }finally{doc.destroy();}
});
test('card creation emits one actor update, keeps prior destinations and retains owned native identities through insertion history',()=>{
 const doc=new Y.Doc({gc:false});try{
 Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Open',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,oldAction=[...overlays.values()][0]!,oldDestination=oldAction.get('destination');
 const id=createId(),actionId=createId(),p=placement(doc),actor={},updates:unknown[]=[];doc.on('update',(_update,origin)=>updates.push(origin));
 const result=createDemoCardScreen(doc,id,actionId,input,p,actor);
 expect(updates).toEqual([actor]);expect(oldAction.get('destination')).toBe(oldDestination);expect((oldDestination as Y.Map<unknown>).toJSON()).toEqual({type:'finish'});
 const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Expected Demo');
 expect(draft.chapters[0]!.screens.at(-1)).toEqual(result.screen);
 expect(canonicalInitialDemoCard(id,actionId,input)).toBe(JSON.stringify({id,title:' Finished ',cardKind:'finish',body:input.body,overlays:[{id:actionId,type:'cta',title:' Finish ',accessibleText:' Finish walkthrough ',rect:{x:0,y:0,width:1,height:1},trigger:'click',enabled:true,destination:{type:'finish'},style:'primary'}]}));
 const screens=root.get('screens') as Y.Map<Y.Map<unknown>>,screen=screens.get(id)!,action=overlays.get(actionId)!,body=screen.get('body'),order=screen.get('overlayOrder'),title=action.get('title');
 for(const field of ['assetId','altText','width','height','fit','crop'])expect(screen.has(field)).toBe(false);
 removeDemoScreen(doc,id,p,actor);expect(screen.get('deleted')).toBe(true);expect(overlays.get(actionId)).toBe(action);expect(action.get('deleted')).toBe(false);
 restoreDemoScreen(doc,id,p,actor);expect(screens.get(id)).toBe(screen);expect(screen.get('body')).toBe(body);expect(screen.get('overlayOrder')).toBe(order);expect(action.get('title')).toBe(title);expect(overlays.get(actionId)).toBe(action);
 expect(updates).toEqual([actor,actor,actor]);
 }finally{doc.destroy();}
});
test('card creation refuses stale gaps and every record ID collision without a live update',()=>{
 const doc=blank();try{
 const p=placement(doc),existing=createId();createDemoScreen(doc,existing,{assetId:createId(),title:'Screen',altText:'Image'},10,10,p,{});
 removeDemoScreen(doc,existing,p,{});
 const cardId=createId(),actionId=createId();createDemoCardScreen(doc,cardId,actionId,input,p,{});removeDemoScreen(doc,cardId,p,{});
 let updates=0;doc.on('update',()=>updates++);const before=Y.encodeStateAsUpdate(doc);
 for(const [id,cta] of [[p.chapterId,createId()],[createId(),p.chapterId],[existing,createId()],[createId(),existing],[cardId,createId()],[createId(),cardId],[actionId,createId()],[createId(),actionId],[actionId,actionId]])expect(()=>createDemoCardScreen(doc,id!,cta!,input,p,{})).toThrow();
 expect(()=>createDemoCardScreen(doc,createId(),createId(),input,{...p,previousScreenId:existing},{})).toThrow();
 expect(()=>createDemoCardScreen(doc,createId(),createId(),input,{...p,chapterId:createId()},{})).toThrow();
 expect(()=>createDemoCardScreen(doc,createId(),createId(),input,p,null as unknown as object)).toThrow();
 expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
test('hidden Screens and owned CTAs both count against creation caps',()=>{
 const doc=blank();try{
 const p=placement(doc);
 const root=doc.getMap('draft'),screens=root.get('screens') as Y.Map<Y.Map<unknown>>,overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>;
 // Build the retained cap fixture once, rather than revalidating the growing
 // whole Draft for 200 unrelated create/remove operations.
 doc.transact(()=>{for(let i=0;i<200;i++){
  const id=createId(),actionId=createId(),native=createDemoCardNative(initialDemoCard(id,actionId,input));
  native.screen.set('deleted',true);screens.set(id,native.screen);overlays.set(actionId,native.action);
 }});
 expect(screens.size).toBe(200);expect(overlays.size).toBe(200);
 const before=Y.encodeStateAsUpdate(doc),draft=decodeDraft(before);if(draft.kind!=='demo')throw Error('Expected Demo');expect(draft.chapters[0]!.screens).toEqual([]);
 let updates=0;doc.on('update',()=>updates++);
 expect(()=>createDemoCardScreen(doc,createId(),createId(),input,p,{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
test('retained native byte overflow is refused before allocating live card records',()=>{
 const doc=blank();try{
 const title=doc.getMap('draft').get('title') as Y.Text;
 // Deleted text is retained history: the live canonical Draft remains small.
 title.insert(0,'x'.repeat(DRAFT_MAX_STATE_BYTES-500));title.delete(0,DRAFT_MAX_STATE_BYTES-500);
 const before=Y.encodeStateAsUpdate(doc);expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);expect(decodeDraft(before).kind).toBe('demo');
 const large={...input,title:'x'.repeat(1000)},p=placement(doc);let updates=0;doc.on('update',()=>updates++);
 expect(()=>createDemoCardScreen(doc,createId(),createId(),large,p,{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
test('full Overlay cap refuses a card even when there is room for another Screen',()=>{
 const doc=blank();try{
 const p=placement(doc),screenId=createId();createDemoScreen(doc,screenId,{assetId:createId(),title:'Screen',altText:'Image'},10,10,p,{});
 const firstId=createId();createDemoCta(doc,firstId,{...input.action,rect:{x:0,y:0,width:1,height:1}},{screenId,previousOverlayId:null,nextOverlayId:null},{});
 const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,order=screen.get('overlayOrder') as Y.Array<string>,first=overlays.get(firstId)!;
 // Clone one legal native CTA; the final decode validates the complete fixture.
 doc.transact(()=>{for(let i=1;i<200;i++){const id=createId(),cta=first.clone();cta.set('id',id);overlays.set(id,cta);order.push([id]);}});
 expect((root.get('screens') as Y.Map<unknown>).size).toBe(1);expect(overlays.size).toBe(200);
 const before=Y.encodeStateAsUpdate(doc),draft=decodeDraft(before);if(draft.kind!=='demo')throw Error('Expected Demo');expect(draft.chapters[0]!.screens[0]!.overlays).toHaveLength(200);
 let updates=0;doc.on('update',()=>updates++);
 expect(()=>createDemoCardScreen(doc,createId(),createId(),input,placement(doc),{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
test('aggregate retained card body budget is checked on scratch state',()=>{
 const doc=blank();try{
 const p=placement(doc),large:DemoCardInput={...input,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'x'.repeat(100_000)}]}]}};
 for(let i=0;i<9;i++){const id=createId();createDemoCardScreen(doc,id,createId(),large,p,{});removeDemoScreen(doc,id,p,{});}
 const before=Y.encodeStateAsUpdate(doc);expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);expect(decodeDraft(before).kind).toBe('demo');
 const incoming:DemoCardInput={...input,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'😀'.repeat(50_000)}]}]}};
 let updates=0;doc.on('update',()=>updates++);
 expect(()=>createDemoCardScreen(doc,createId(),createId(),incoming,p,{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
