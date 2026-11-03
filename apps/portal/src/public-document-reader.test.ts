import { expect, test } from 'bun:test';
import { buildBlankDraft, createId, type DocumentDraft } from '@ossie/shared';
import { PublicDocumentReaderController, validatePublicDocumentPayload } from './public-document-reader';
function payload(theme='ossie-pop'){const draft=buildBlankDraft('document','Shared','').canonical as DocumentDraft;draft.sections[0]!.blocks=[{id:createId(),type:'header',title:'Start here'}];return {draft,publicationTheme:theme,publicationFontPair:'ossie-pop'};}
const ok=(value:unknown)=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
test('authenticated preview sends same-origin credentials and clears a confirmed copy on read-authority loss',async()=>{
 let calls=0,credentials:RequestCredentials|undefined;
 const controller=new PublicDocumentReaderController('/api/contents/private/links/link/preview',()=>{},(async(_url:RequestInfo|URL,init?:RequestInit)=>{credentials=init?.credentials;return ++calls===1?ok(payload()):new Response('',{status:403});}) as unknown as typeof fetch,{privatePreview:true});
 await controller.refresh();expect(credentials).toBe('same-origin');expect(controller.view.payload).not.toBeNull();await controller.refresh();expect(controller.view.payload).toBeNull();expect(controller.view.unavailable).toBe(true);controller.dispose();
});
test('public readers keep credentials omitted and do not interpret an unexpected 403 as authoritative Link absence',async()=>{
 let calls=0;const controller=new PublicDocumentReaderController('/api/public/documents/org/project/link',()=>{},(async()=>++calls===1?ok(payload()):new Response('',{status:403})) as unknown as typeof fetch);
 await controller.refresh();await controller.refresh();expect(controller.view.payload).not.toBeNull();expect(controller.view.unavailable).toBe(false);expect(controller.view.error).toBeTruthy();controller.dispose();
});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
test('fresh Share denial clears confirmed content, aborts a prior read and ignores its late result',async()=>{
 const pending=deferred<Response>();let calls=0,signal:AbortSignal|undefined;
 const controller=new PublicDocumentReaderController('/public',()=>{},(async(_url:RequestInfo|URL,init?:RequestInit)=>{signal=init?.signal as AbortSignal;return ++calls===1?ok(payload()):pending.promise;}) as unknown as typeof fetch);
 await controller.refresh();const read=controller.refresh();controller.markUnavailable();
 expect(signal?.aborted).toBe(true);expect(controller.view.payload).toBeNull();expect(controller.view.unavailable).toBe(true);
 pending.resolve(ok(payload()));await read;expect(controller.view.payload).toBeNull();expect(controller.view.unavailable).toBe(true);controller.dispose();
});
test('font-only refresh applies approved current pair and retains the exact immutable draft',async()=>{
 const value=payload();let calls=0;
 const controller=new PublicDocumentReaderController('/public',()=>{},(async()=>ok(++calls===1?value:{...value,publicationFontPair:'atelier'})) as unknown as typeof fetch);
 await controller.refresh();const original=controller.view.payload!.draft;await controller.refresh();
 expect(controller.view.payload!.publicationTheme).toBe('ossie-pop');expect(controller.view.payload!.publicationFontPair).toBe('atelier');expect(controller.view.payload!.draft).toBe(original);
 expect(()=>validatePublicDocumentPayload({...value,publicationFontPair:'uploaded'})).toThrow();
 const {publicationFontPair,...missing}=value;expect(()=>validatePublicDocumentPayload(missing)).toThrow();controller.dispose();
});
test('public read omits credentials/no-store, keeps exact immutable draft on theme refresh and uses no parallel requests',async()=>{
 const first=deferred<Response>(),value=payload();let calls=0,options:RequestInit|undefined;
 const transport=(async(_url:RequestInfo|URL,init?:RequestInit)=>{calls++;options=init;return calls===1?first.promise:ok({...value,publicationTheme:'midnight-signal'});}) as unknown as typeof fetch;
 const controller=new PublicDocumentReaderController('/public',()=>{},transport),pending=controller.refresh();controller.refresh();expect(calls).toBe(1);expect(options?.credentials).toBe('omit');expect(options?.cache).toBe('no-store');first.resolve(ok(value));await pending;const draft=controller.view.payload!.draft;await controller.refresh();expect(controller.view.payload!.draft).toBe(draft);expect(controller.view.payload!.publicationTheme).toBe('midnight-signal');controller.dispose();
});
test('transient failure retains confirmed snapshot while authoritative 404 clears it',async()=>{const value=payload();let calls=0;const controller=new PublicDocumentReaderController('/public',()=>{},(async()=>++calls===1?ok(value):calls===2?new Response('',{status:503}):new Response('',{status:404})) as unknown as typeof fetch);await controller.refresh();const draft=controller.view.payload!.draft;await controller.refresh();expect(controller.view.payload!.draft).toBe(draft);expect(controller.view.error).toBeTruthy();await controller.refresh();expect(controller.view.payload).toBeNull();expect(controller.view.unavailable).toBe(true);controller.dispose();});
test('disposal aborts and ignores late public responses without notifying or restoring snapshot',async()=>{const pending=deferred<Response>();let updates=0,signal:AbortSignal|undefined;const controller=new PublicDocumentReaderController('/public',()=>{updates++;},(async(_url:RequestInfo|URL,options?:RequestInit)=>{signal=options?.signal as AbortSignal;return pending.promise;}) as unknown as typeof fetch);const read=controller.refresh();expect(updates).toBe(1);controller.dispose();expect(signal?.aborted).toBe(true);pending.resolve(ok(payload()));await read;expect(updates).toBe(1);expect(controller.view.payload).toBeNull();});
test('required media recheck queues one read after an in-flight request rather than racing it',async()=>{const pending=deferred<Response>();let calls=0;const controller=new PublicDocumentReaderController('/public',()=>{},(async()=>++calls===1?pending.promise:new Response('',{status:404})) as unknown as typeof fetch);const initial=controller.refresh();controller.refresh(true);controller.refresh(true);expect(calls).toBe(1);pending.resolve(ok(payload()));await initial;await new Promise(resolve=>setTimeout(resolve,0));expect(calls).toBe(2);expect(controller.view.unavailable).toBe(true);controller.dispose();});
test('malformed payload, private extra keys, unknown theme and unsafe body links never partially render',()=>{
 const value=payload();expect(validatePublicDocumentPayload(value).draft).toEqual(value.draft);expect(()=>validatePublicDocumentPayload({...value,publisher:'private'})).toThrow();expect(()=>validatePublicDocumentPayload({...value,publicationTheme:'unknown'})).toThrow();expect(()=>validatePublicDocumentPayload({...value,theme:'ossie-pop',publicationTheme:undefined})).toThrow();
 const duplicate=structuredClone(value);duplicate.draft.sections[0]!.blocks.push(structuredClone(duplicate.draft.sections[0]!.blocks[0]!));expect(()=>validatePublicDocumentPayload(duplicate)).toThrow();
 const unsafe=structuredClone(value);unsafe.draft.sections[0]!.blocks=[{id:createId(),type:'text',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Click',marks:[{type:'link',attrs:{href:'javascript:alert(1)',target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}}]}]}]}}];expect(()=>validatePublicDocumentPayload(unsafe)).toThrow();
});
test('malformed initial response is generic failure, and changed immutable payload retains last confirmed copy',async()=>{let calls=0;const value=payload(),changed=structuredClone(value);changed.draft.title='Unexpected retarget';const controller=new PublicDocumentReaderController('/public',()=>{},(async()=>ok(++calls===1?{draft:null,publicationTheme:'ossie-pop'}:calls===2?value:changed)) as unknown as typeof fetch);await controller.refresh();expect(controller.view.payload).toBeNull();expect(controller.view.error).toBeTruthy();await controller.refresh();const original=controller.view.payload!.draft;await controller.refresh();expect(controller.view.payload!.draft).toBe(original);expect(controller.view.error).toBeTruthy();controller.dispose();});
test('default transport calls native fetch with the global receiver',async()=>{
 const original=globalThis.fetch;let receiver:unknown;
 try {
  globalThis.fetch=Object.assign(async function(this:unknown){receiver=this;if(this!==globalThis)throw new TypeError('Illegal invocation');return ok(payload());},{preconnect:original.preconnect}) as typeof fetch;
  const controller=new PublicDocumentReaderController('/public',()=>{});await controller.refresh();expect(receiver===globalThis).toBe(true);expect(controller.view.payload).not.toBeNull();expect(controller.view.error).toBe('');controller.dispose();
 }finally {globalThis.fetch=original;}
});


test('public Document emoji literals roundtrip unchanged while malformed icon shapes never partially render',()=>{
 for(const icon of ['🐙','👩🏽‍💻','🇮🇳','1️⃣']){const value=payload();value.draft.icon=icon;const accepted=validatePublicDocumentPayload(value);expect(accepted.draft.icon).toBe(icon);expect(accepted.draft).toEqual(value.draft);expect(accepted.draft).not.toBe(value.draft);}
 for(const icon of ['', 'prose', '🐙🐙', ' 🐙 ', '❤', '\uD800', {emoji:'🐙'}, ['🐙']]){const value=payload();Object.assign(value.draft,{icon});expect(()=>validatePublicDocumentPayload(value)).toThrow();}
});

test('published Markdown bodies retain source and reject mixed or unbounded representations', () => {
 const value=payload();
 value.draft.sections[0]!.blocks=[{id:createId(),type:'text',body:{type:'doc',content:[{type:'markdown',text:'# Read this\n\n| A | B |\n| - | - |\n| 1 | 2 |'}]}}];
 expect(validatePublicDocumentPayload(value).draft).toEqual(value.draft);
 for (const content of [
  [{type:'markdown',text:'x',extra:true}],
  [{type:'markdown',text:'x'},{type:'paragraph',content:[]}],
  [{type:'markdown',text:'x'.repeat(100001)}],
  [{type:'markdown',text:'\u0000'}],
 ]) {
  const invalid=structuredClone(value); (invalid.draft.sections[0]!.blocks[0] as {body:unknown}).body={type:'doc',content};
  expect(()=>validatePublicDocumentPayload(invalid)).toThrow();
 }
});
