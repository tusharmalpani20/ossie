import {expect,test} from 'bun:test';
import {captureRetakeReview} from '../src/capture-retake-review';
import type {CaptureAction} from '../src/capture-ui-types';
import type {CaptureRetakeRecovery} from '../src/capture-types';
const id=(n:number)=>'01K6DECKBR89TE8WT9PS'+String(n).padStart(6,'0');
const op=(n:number)=>'3b749df4-2b8a-45b1-89e4-'+String(n).padStart(12,'0');
const row=(n:number):CaptureAction=>({id:id(n),assetId:id(n+100),sequence:n,instruction:'Click '+n,pageTitle:'Page '+n,sourceUrl:'https://example.test/',viewport:{width:800,height:600},click:{x:n/10,y:.2},capturedAt:'2026-10-05T00:00:00.000Z'});
const selected=(n:number)=>({actionId:id(n),instruction:'Edited '+n,altText:'Description '+n});
const recovery=():CaptureRetakeRecovery=>({review:{title:'Edited title',summary:'Edited summary',actions:[selected(1)],excluded:[],selectedActionId:null},pending:null,results:[]});
const options=(count:number,retake?:CaptureRetakeRecovery)=>({kind:'document' as const,confirmedCount:count,...(retake?{retake}:{})});
test('legacy review maps all actual metadata with blank alt and owned copies',()=>{
 const rows=[row(1),row(2)];const result=captureRetakeReview(rows,options(2));
 expect(result.items.map(v=>[v.actionId,v.instruction,v.altText])).toEqual([[id(1),'Click 1',''],[id(2),'Click 2','']]);
 expect(result.selected).toBe(id(1));expect(result.title).toBe('');expect(result.unresolved).toBeNull();
 result.items[0]!.source.click.x=.9;expect(rows[0]!.click.x).toBe(.1);
});
test('chained replacements never append replaced originals or discarded candidates as ordinary actions',()=>{
 const state=recovery();state.review.actions=[selected(3)];
 state.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:'candidate'},
 {sourceActionId:id(2),candidateActionId:id(3),operationId:op(2),choice:'candidate'},
 {sourceActionId:id(3),candidateActionId:id(4),operationId:op(3),choice:'original'}];
 const result=captureRetakeReview([1,2,3,4,5].map(row),options(5,state));
 expect(result.items.map(v=>v.actionId)).toEqual([id(3),id(5)]);expect(result.items[0]!.source.click.x).toBe(.3);
 expect(result.items[0]!.source.assetId).toBe(id(103));expect(result.items[1]!.altText).toBe('');
 expect(result.title).toBe('Edited title');expect(result.selected).toBe(id(3));
});
test('saved ordering, exclusions, selected identity and exact flags survive actual source joins',()=>{
 const state=recovery();state.review.actions=[{...selected(3),includeSourceLink:false,annotations:[],redactionOperationId:op(7)},selected(1)];state.review.excluded=[selected(2)];state.review.selectedActionId=id(1);
 const result=captureRetakeReview([1,2,3,4].map(row),options(4,state));
 expect(result.items.map(v=>v.actionId)).toEqual([id(3),id(1),id(4)]);expect(result.removed.map(v=>v.actionId)).toEqual([id(2)]);
 expect(result.items[0]!.includeSourceLink).toBe(false);expect(result.items[0]!.annotations).toEqual([]);expect(result.items[0]!.redactionOperationId).toBe(op(7));
 expect(Object.hasOwn(result.items[1]!,'includeSourceLink')).toBe(false);expect(result.selected).toBe(id(1));
 result.items[0]!.annotations!.push({id:id(50),type:'box',x:.1,y:.1,width:.1,height:.1,label:'New'});expect(state.review.actions[0]!.annotations).toEqual([]);
});
test('unresolved compare uses separate actual source pixels and fresh candidate metadata, hidden until choice',()=>{
 const state=recovery();state.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:null}];
 const result=captureRetakeReview([row(1),row(2)],options(2,state));
 expect(result.items.map(v=>v.actionId)).toEqual([id(1)]);expect(result.unresolved!.source.assetId).toBe(id(101));expect(result.unresolved!.candidate.assetId).toBe(id(102));expect(result.unresolved!.candidate.click.x).toBe(.2);
 result.unresolved!.result.choice='original';expect(state.results[0]!.choice).toBeNull();
});
test('missing or malformed full list and snapshots fail instead of displaying a partial or mismatched source',()=>{
 const state=recovery();state.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:'original'}];
 for(const [rows,count] of [[[row(1)],2],[[row(1)],1],[[row(1),row(1)],2],[[row(2),row(1)],2],[[{...row(1),viewport:{width:0,height:600}}],1]] as [CaptureAction[],number][])
  expect(()=>captureRetakeReview(rows,options(count,state))).toThrow();
 expect(()=>captureRetakeReview([row(1)],options(1,{...recovery(),review:{...recovery().review,actions:[selected(3)]}}))).toThrow();
 expect(()=>captureRetakeReview([row(1)],options(1,{...recovery(),review:{...recovery().review,extra:true}} as CaptureRetakeRecovery))).toThrow();
 expect(()=>captureRetakeReview(Array.from({length:201},(_,i)=>row(i+1)),options(201))).toThrow();
});

test('replacement snapshot must agree with its ordered choices before sources are displayed',()=>{
 const state=recovery();state.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:'candidate'}];
 expect(()=>captureRetakeReview([row(1),row(2)],options(2,state))).toThrow();
});
