import { expect,test } from 'bun:test';
import { CaptureEditorReviewClient } from '../src/capture-editor-review';
import type { ConnectionState } from '../src/extension-types';
const id=(n:number)=>`01K6M00000000000000000000${n}`;
const connection=():ConnectionState=>({instance:{id:id(1),origin:'https://ossie.example',label:'Ossie',protocolMajor:1,capture:true},user:{id:id(2),name:'Tester',email:'tester@example.test'},organization:{id:id(3),name:'Guides',slug:'guides',role:'member',internalTheme:'default'},project:{id:id(4),organizationId:id(3),name:'Research',slug:'research',role:'member'},sessionExpiresAt:'2099-01-01T00:00:00Z',pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false});
const reply=()=>({hint:{version:1,origin:'https://ossie.example',projectId:id(4),destination:{type:'existing',kind:'document',contentId:id(5),expectedGeneration:2,expectedRevision:9,placement:{sectionId:id(6),previousBlockId:null,nextBlockId:null}}},review:{content:{id:id(5),projectId:id(4),kind:'document',title:'Research guide',generation:2,revision:9},gap:{kind:'document',parent:{id:id(6),title:'Sources',position:1},position:1,previous:null,next:null}}});
test('explicit prepare and stored review accept only independently checked scope/gap and own copies',async()=>{
 const calls:string[]=[],raw=reply();const client=new CaptureEditorReviewClient(connection(),()=>{},async action=>{calls.push(action);return raw;});
 await client.read('captureEditorPrepare');expect(calls).toEqual(['captureEditorPrepare']);expect(client.view.checked?.hint).toEqual(raw.hint);
 raw.hint.destination.expectedRevision=10;expect(client.view.checked?.hint.destination.expectedRevision).toBe(9);
 const checked=client.view.checked!;if(checked.hint.destination.kind!=='document')throw new Error('Document expected');checked.hint.destination.placement.nextBlockId=id(7);const owned=client.view.checked!;if(owned.hint.destination.kind!=='document')throw new Error('Document expected');expect(owned.hint.destination.placement.nextBlockId).toBeNull();
 await client.read('captureEditorReview');expect(client.view.checked).toBeNull();expect(client.view.error).not.toBe('');client.dispose();
});
test('absent preparation never starts capture; malformed or foreign replies withhold checked destination',async()=>{
 for(const value of [null,{...reply(),extra:'private'}, {...reply(),hint:{...reply().hint,projectId:id(7)}}, {...reply(),review:{...reply().review,content:{...reply().review.content,revision:10}}}]){
  const client=new CaptureEditorReviewClient(connection(),()=>{},async()=>value);await client.read('captureEditorReview');expect(client.view.checked).toBeNull();expect(client.view.loading).toBe(false);client.dispose();
 }
 const expired={...connection(),sessionExpiresAt:'2000-01-01T00:00:00Z'};let calls=0;const client=new CaptureEditorReviewClient(expired,()=>{},async()=>{calls++;return reply();});await client.read('captureEditorPrepare');expect(calls).toBe(0);client.dispose();
});
test('retired or timed-out reads cannot restore checked Start state through ignored late replies',async()=>{
 let resolve!:(value:unknown)=>void,expire!:()=>void;let notices=0;
 const client=new CaptureEditorReviewClient(connection(),()=>{notices++;},()=>new Promise(yes=>{resolve=yes;}),callback=>{expire=callback;return()=>{};});
 const reading=client.read('captureEditorPrepare');expire();await reading;expect(client.view.checked).toBeNull();expect(client.view.error).not.toBe('');
 const before=notices;resolve(reply());await Promise.resolve();expect(notices).toBe(before);expect(client.view.checked).toBeNull();
 const second=client.read('captureEditorReview');client.dispose();await second;resolve(reply());await Promise.resolve();expect(client.view.checked).toBeNull();
});
test('fresh permission denial removes checked labels and requests connection refresh only while owned',async()=>{
 let deny=false,lost=0;const client=new CaptureEditorReviewClient(connection(),()=>{},async()=>{if(deny)throw Object.assign(new Error('private server diagnostics'),{status:403});return reply();},undefined,()=>{lost++;});
 await client.read('captureEditorPrepare');expect(client.view.checked).not.toBeNull();deny=true;
 await client.read('captureEditorReview');expect(client.view.checked).toBeNull();expect(lost).toBe(1);expect(client.view.error).not.toContain('private server diagnostics');client.dispose();
});

const demoReply=()=>({hint:{...reply().hint,destination:{...reply().hint.destination,kind:'demo',placement:{chapterId:id(6),previousScreenId:null,nextScreenId:null}}},review:{...reply().review,content:{...reply().review.content,kind:'demo'},gap:{...reply().review.gap,kind:'demo'}}});
test('editor review is bound to the chosen kind; neither kind converts a foreign proposal',async()=>{
 for(const kind of ['document','demo'] as const){
  const matching=kind==='demo'?demoReply():reply(),foreign=kind==='demo'?reply():demoReply();
  let value:unknown=matching;
  const client=new CaptureEditorReviewClient(connection(),()=>{},async()=>value,undefined,undefined,kind);
  await client.read('captureEditorPrepare');expect(client.view.checked?.hint.destination.kind).toBe(kind);
  value=foreign;await client.read('captureEditorReview');expect(client.view.checked).toBeNull();expect(client.view.error).not.toBe('');client.dispose();
 }
});
