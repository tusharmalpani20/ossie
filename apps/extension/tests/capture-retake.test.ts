import { expect, test } from 'bun:test';
import { validateCaptureRetakeRecovery } from '../src/capture-retake';
import type { CaptureRecord, CaptureRetakeRecovery } from '../src/capture-types';
const id = (n:number) => '01K6DECKBR89TE8WT9PS' + String(n).padStart(6,'0');
const op = (n:number) => '3b749df4-2b8a-45b1-89e4-' + String(n).padStart(12,'0');
const action = (n:number) => ({ actionId:id(n),instruction:'',altText:'' });
const context = { scope:{kind:'document'},serverReceipt:{state:'paused'},localState:'reviewing',pendingAction:null,finish:null,saved:null } as CaptureRecord;
const recovery = ():CaptureRetakeRecovery => ({review:{title:'',summary:'',actions:[action(1)],excluded:[],selectedActionId:id(1)},pending:null,results:[]});
test('retake recovery copies unfinished edits, omitted optional fields and explicit candidate choices',()=>{
 const value=recovery(); value.review.actions[0]!.includeSourceLink=false;
 value.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:'candidate'},
 {sourceActionId:id(2),candidateActionId:id(3),operationId:op(2),choice:'original'}];
 value.review.actions=[action(2)]; value.review.selectedActionId=id(2);
 const parsed=validateCaptureRetakeRecovery(value,context);
 expect(parsed).toEqual(value); parsed.review.actions[0]!.instruction='changed';
 expect(value.review.actions[0]!.instruction).toBe(''); expect(Object.hasOwn(parsed.review.actions[0]!,'annotations')).toBe(false);
});
test('unresolved candidate remains hidden and only one pending or unresolved operation is recoverable',()=>{
 const value=recovery(); value.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:null}];
 expect(validateCaptureRetakeRecovery(value,context)).toEqual(value);
 value.review.actions.push(action(2)); expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow(); value.review.actions.pop();
 expect(()=>validateCaptureRetakeRecovery({...value,results:[...value.results,{sourceActionId:id(1),candidateActionId:id(3),operationId:op(2),choice:'original'}]},context)).toThrow();
 value.pending={sourceActionId:id(1),operationId:op(2)}; expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
 value.results=[]; expect(validateCaptureRetakeRecovery(value,context)).toEqual(value);
 for(const change of [{finish:{}},{saved:{}},{redaction:{pending:{},results:[]}},{localState:'saved'},{serverReceipt:{state:'finished'}}, {pendingAction:{operationId:op(3)}}])
  expect(()=>validateCaptureRetakeRecovery(value,{...context,...change} as CaptureRecord)).toThrow();
 expect(validateCaptureRetakeRecovery(value,{...context,pendingAction:{operationId:op(2)}} as CaptureRecord)).toEqual(value);
});
test('ordered replacements reject stale sources, duplicate operations, cycles and inconsistent review sets',()=>{
 const value=recovery(); value.results=[{sourceActionId:id(1),candidateActionId:id(2),operationId:op(1),choice:'candidate'}];
 expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
 value.review.actions=[action(2)];value.review.selectedActionId=id(2);
 for(const result of [ {sourceActionId:id(1),candidateActionId:id(3),operationId:op(2),choice:'original'},
  {sourceActionId:id(2),candidateActionId:id(1),operationId:op(2),choice:'candidate'},
  {sourceActionId:id(2),candidateActionId:id(3),operationId:op(1),choice:'original'},
  {sourceActionId:id(2),candidateActionId:id(2),operationId:op(2),choice:'original'} ])
  expect(()=>validateCaptureRetakeRecovery({...value,results:[...value.results,result]},context)).toThrow();
});
test('strict recovery rejects unknown, inherited, accessor, hidden and malformed nested fields without invoking getters',()=>{
 const value=recovery(); let reads=0;
 const accessor={...value}; Object.defineProperty(accessor,'review',{enumerable:true,get(){reads++;return value.review;}});
 const inherited=Object.create(value); const hidden={...value};Object.defineProperty(hidden,'secret',{value:true});
 const symbol={...value,[Symbol('private')]:true}; const badArray=recovery(); Object.defineProperty(badArray.review.actions,'0',{enumerable:true,get(){reads++;return action(1);}});
 for(const bad of [null, accessor,inherited,hidden,symbol,badArray,{...value,extra:true},{...value,review:{...value.review,actions:[{...action(1),secret:true}]}},
 {...value,review:{...value.review,excluded:[action(1)]}},{...value,review:{...value.review,selectedActionId:id(2)}}])
  expect(()=>validateCaptureRetakeRecovery(bad,context)).toThrow();
 expect(reads).toBe(0);
});
test('recovery kind rules and independent UTF-8 budget reject unsafe annotation or oversized review',()=>{
 const value=recovery();value.review.actions[0]!.annotations=[];value.review.actions[0]!.includeSourceLink=false;
 expect(validateCaptureRetakeRecovery(value,context)).toEqual(value);
 expect(()=>validateCaptureRetakeRecovery(value,{...context,scope:{kind:'demo'}} as CaptureRecord)).toThrow();
 value.review.actions=Array.from({length:200},(_,i)=>({...action(i+1),instruction:'💜'.repeat(500),altText:'💜'.repeat(500)}));
 expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
 value.review.actions=Array.from({length:201},(_,i)=>action(i+1));expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
});

test('recoverable review retains excluded ordering and both-kind redaction choice without granting action authority',()=>{
 const value=recovery();value.review.excluded=[action(4),action(3)];value.review.actions[0]!.redactionOperationId=op(9);
 for(const kind of ['document','demo'] as const) expect(validateCaptureRetakeRecovery(value,{...context,scope:{kind}} as CaptureRecord)).toEqual(value);
 value.review.actions[0]!.redactionOperationId='not-an-operation';expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
 value.review.actions[0]!.redactionOperationId=op(9); value.results=Array.from({length:201},(_,i)=>({sourceActionId:id(1),candidateActionId:id(i+2),operationId:op(i+1),choice:'original' as const}));
 expect(()=>validateCaptureRetakeRecovery(value,context)).toThrow();
});
