import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {createId,buildBlankDraft,decodeDraft} from './index';
import {validateDemoCardInput,initialDemoCard,createDemoCardNative,materializeDemoCardScreen} from './demo-card-model';
const body={type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:'Check the research sources.'}]}]};
const input={cardKind:'welcome' as const,title:'Research walkthrough',body,action:{title:'Start walkthrough',accessibleText:'Start the research walkthrough',style:'primary' as const,destination:{type:'next' as const}}};
test('card input preserves literal text and independently copies body and destination',()=>{
 const supplied=structuredClone(input),value=validateDemoCardInput(supplied);
 supplied.body.content[0]!.content[0]!.text='Changed';supplied.action.destination={type:'finish'} as any;
 expect(value.body).toEqual(body);expect(value.action.destination).toEqual({type:'next'});
 const card=initialDemoCard(createId(),createId(),value);expect(card.overlays).toHaveLength(1);expect(card.overlays[0]!.rect).toEqual({x:0,y:0,width:1,height:1});
 for(const field of ['assetId','altText','width','height','fit','crop'])expect(card).not.toHaveProperty(field);
});
test.each(['welcome','finish'] as const)('%s card native round trip retains rich body and owned CTA without media',cardKind=>{
 const supplied={...input,cardKind,action:{...input.action,destination:cardKind==='finish'?{type:'finish' as const}:{type:'next' as const}}};
 const card=initialDemoCard(createId(),createId(),supplied),native=createDemoCardNative(card),doc=new Y.Doc();
 try{const records=doc.getMap('records');records.set('screen',native.screen);records.set('overlays',new Y.Map([[card.overlays[0]!.id,native.action]]));
 const bytes=Y.encodeStateAsUpdate(doc),copy=new Y.Doc();try{Y.applyUpdate(copy,bytes);expect(materializeDemoCardScreen(card.id,copy.getMap('records').get('screen'),copy.getMap('records').get('overlays') as Y.Map<unknown>)).toEqual(card);}finally{copy.destroy();}
 }finally{doc.destroy();}
});
test('strict card grammar refuses hybrids, unsafe bodies and implicit completion',()=>{
 for(const patch of [{cardKind:'other'},{title:' '},{body:{type:'doc',content:[{type:'html',text:'<script>'}]}},{assetId:createId()},{width:100},{crop:null},{action:{...input.action,title:' '}},{action:{...input.action,destination:{type:'url',url:'javascript:alert(1)'}}},{cardKind:'finish'}])expect(()=>validateDemoCardInput({...input,...patch})).toThrow();
 expect(()=>initialDemoCard('not-an-id',createId(),input)).toThrow();const id=createId();expect(()=>initialDemoCard(id,id,input)).toThrow();
});
test('native card rejects malformed CTA ownership, count and geometry',()=>{
 const card=initialDemoCard(createId(),createId(),input),native=createDemoCardNative(card),doc=new Y.Doc();
 try{const records=doc.getMap('records');records.set('screen',native.screen);const overlays=new Y.Map([[card.overlays[0]!.id,native.action]]);records.set('overlays',overlays);
 native.screen.set('assetId',null);expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();native.screen.delete('assetId');
 native.action.set('screenId',createId());expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();native.action.set('screenId',card.id);
 (native.action.get('rect') as Y.Map<unknown>).set('width',.5);expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();(native.action.get('rect') as Y.Map<unknown>).set('width',1);
 (native.screen.get('overlayOrder') as Y.Array<string>).delete(0,1);expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();
 }finally{doc.destroy();}
});
test('complete ordered native card is decoded by the additive saved Screen union',()=>{
 const initial=buildBlankDraft('demo','Walkthrough',''),doc=new Y.Doc();
 try{Y.applyUpdate(doc,initial.state);const root=doc.getMap('draft'),card=initialDemoCard(createId(),createId(),input),native=createDemoCardNative(card);
 (root.get('screens') as Y.Map<unknown>).set(card.id,native.screen);(root.get('overlays') as Y.Map<unknown>).set(card.overlays[0]!.id,native.action);
 const chapters=root.get('chapters') as Y.Map<Y.Map<unknown>>;
 (chapters.values().next().value!.get('screenOrder') as Y.Array<string>).push([card.id]);
 const before=Y.encodeStateAsUpdate(doc),draft=decodeDraft(before);if(draft.kind!=='demo')throw Error('Expected Demo');
 expect(draft.chapters[0]!.screens).toEqual([card]);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});

test('retained card keeps its body and action, and native Finish cannot become implicit',()=>{
 const card=initialDemoCard(createId(),createId(),input),native=createDemoCardNative(card),doc=new Y.Doc();
 try{const records=doc.getMap('records');records.set('screen',native.screen);const overlays=new Y.Map([[card.overlays[0]!.id,native.action]]);records.set('overlays',overlays);
 native.screen.set('deleted',true);expect(materializeDemoCardScreen(card.id,native.screen,overlays)).toEqual(card);
 native.screen.set('cardKind','finish');expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();
 native.action.set('destination',new Y.Map([['type','finish']]));expect(materializeDemoCardScreen(card.id,native.screen,overlays).overlays[0].destination).toEqual({type:'finish'});
 native.action.set('deleted',true);expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();
 }finally{doc.destroy();}
});

test('card input is exact plain data and never evaluates accessors',()=>{
 let reads=0;const getter={...input};Object.defineProperty(getter,'title',{enumerable:true,get(){reads++;return input.title;}});
 const hidden={...input};Object.defineProperty(hidden,'assetId',{value:null});
 const symbol={...input,[Symbol('media')]:null};
 const inherited=Object.assign(Object.create({assetId:null}),input);
 const destination={type:'next'};Object.defineProperty(destination,'screenId',{value:createId()});
 for(const value of [getter,hidden,symbol,inherited,{...input,action:{...input.action,destination}}])expect(()=>validateDemoCardInput(value)).toThrow();
 expect(reads).toBe(0);
});
test('card native record requires lifecycle state and nonblank action labels',()=>{
 const card=initialDemoCard(createId(),createId(),{...input,title:' Research ',action:{...input.action,title:' Start ',accessibleText:' Start research '}}),native=createDemoCardNative(card),doc=new Y.Doc();
 try{const records=doc.getMap('records');records.set('screen',native.screen);const overlays=new Y.Map([[card.overlays[0]!.id,native.action]]);records.set('overlays',overlays);
 expect(materializeDemoCardScreen(card.id,native.screen,overlays)).toEqual(card);
 native.screen.delete('deleted');expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();native.screen.set('deleted',false);
 (native.action.get('title') as Y.Text).delete(0,7);(native.action.get('title') as Y.Text).insert(0,' ');expect(()=>materializeDemoCardScreen(card.id,native.screen,overlays)).toThrow();
 }finally{doc.destroy();}
});
