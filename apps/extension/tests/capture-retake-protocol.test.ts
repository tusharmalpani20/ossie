import {expect,test} from 'bun:test';
import {captureRetakeCommand} from '../src/capture-retake-protocol';
const id='01K6DECKBR89TE8WT9PS38EVKN',op='3b749df4-2b8a-45b1-89e4-a11f9ce4e612';
const review=()=>({title:'',summary:'',actions:[{actionId:id,instruction:'',altText:'',includeSourceLink:false}],excluded:[],selectedActionId:id});
const arm=()=>({action:'captureArmRetake',captureSessionId:id,sourceActionId:id,review:review()});
const choose=()=>({action:'captureChooseRetake',captureSessionId:id,operationId:op.toUpperCase(),choice:'candidate',replacement:{instruction:'',altText:'',includeSourceLink:false}});
test('retake protocol copies bounded unfinished review and replacement while preserving omissions',()=>{
 const a=arm(),parsed=captureRetakeCommand(a);a.review.actions[0]!.instruction='mutated';expect(parsed.action).toBe('captureArmRetake');if(parsed.action==='captureArmRetake')expect(parsed.review.actions[0]!.instruction).toBe('');
 const c=choose(),result=captureRetakeCommand(c);c.replacement.altText='changed';expect(result).toEqual({...choose(),operationId:op});
 const cancel={action:'captureCancelRetake',captureSessionId:id};
 expect(captureRetakeCommand({...cancel,operationId:op.toUpperCase()})).toEqual({...cancel,operationId:op});
 expect(()=>captureRetakeCommand(cancel)).toThrow();
 expect(()=>captureRetakeCommand({...cancel,operationId:'bad'})).toThrow();
 expect(Object.hasOwn(captureRetakeCommand({action:'captureChooseRetake',captureSessionId:id,operationId:op,choice:'original'}),'replacement')).toBe(false);
});
test('protocol rejects accessors, unknown authority fields, invalid IDs, bounds and replacement fields synchronously',()=>{
 let reads=0;const getter=Object.defineProperty(arm(),'review',{enumerable:true,get(){reads++;return review();}});
 for(const value of [null,[],getter,Object.assign(Object.create({inherited:true}),arm()),{...arm(),credential:'private'},{...arm(),captureSessionId:'../id'},
 {...arm(),review:{...review(),title:'x'.repeat(256)}},{...choose(),operationId:'../op'},{...choose(),choice:'automatic'},{action:'captureChooseRetake',captureSessionId:id,operationId:op,choice:'candidate'},{...choose(),choice:'original'},
 {...choose(),replacement:{instruction:'x'.repeat(1001),altText:''}},{...choose(),replacement:{instruction:'',altText:'\0'}},
 {...choose(),replacement:{instruction:'',altText:'',includeSourceLink:undefined}},{...choose(),replacement:{instruction:'',altText:'',annotations:[]}}])expect(()=>captureRetakeCommand(value)).toThrow();
 expect(reads).toBe(0);
});
