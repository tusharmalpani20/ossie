import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test, spyOn } from 'bun:test';
import { buildCaptureDraft, createId, demoPublicationReadiness, type DemoDraft, type DemoPublication } from '@ossie/shared';
import { readPrivateDemoPublication } from './private-demo-publication';
import type { DemoPublicationRequest } from './demo-publication-response';
import { publicationDraftDigest } from './document-publication-source';
async function fixture() {
 const draft=buildCaptureDraft('demo','Immutable flow','Saved summary',[{assetId:createId(),width:800,height:600,instruction:'Finish',altText:'Saved results',sourceUrl:null,click:{x:.5,y:.5}}]).canonical as DemoDraft;
 const publication:DemoPublication={id:createId(),contentId:createId(),projectId:createId(),kind:'demo',title:draft.title,summary:draft.summary,publishedAt:'2026-10-04T10:00:00.000Z',publishedBy:{id:createId(),name:'Peer publisher'},source:{generation:2,revision:7,draftDigest:await publicationDraftDigest(JSON.stringify(draft))},...demoPublicationReadiness(draft).counts};
 const detail={publication:structuredClone(publication),draft};
 const calls:{path:string;body:unknown;signal:AbortSignal|undefined}[]=[];
 const request:DemoPublicationRequest=async<T>(path:string,body?:unknown,options?:{signal:AbortSignal})=>{calls.push({path,body,signal:options?.signal});return structuredClone(detail) as T;};
 return {publication,detail,calls,request};
}
test('reads a peer-published immutable Demo with exact GET and preserves source and appearance-free bytes',async()=>{
 const f=await fixture(),before=JSON.stringify(f),signal=new AbortController().signal;
 const result=await readPrivateDemoPublication(f.publication,signal,f.request);
 expect(result).toEqual(f.detail);expect(f.calls).toEqual([{path:`/api/contents/${f.publication.contentId}/publications/${f.publication.id}`,body:undefined,signal}]);
 expect(JSON.stringify({...f,calls:[]})).toBe(before);expect(result.publication.publishedBy.name).toBe('Peer publisher');
});
test('rejects invalid expected metadata before any private request',async()=>{
 const f=await fixture();f.publication.source.revision=0;
 await expect(readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).rejects.toThrow();expect(f.calls).toHaveLength(0);
});
test('rejects foreign, altered, extra metadata and all source/count/publisher mismatches',async()=>{
 for(const kind of ['id','content','project','source','publisher','counts','title','extra'] as const){
  const f=await fixture(),p=f.detail.publication;
  if(kind==='id')p.id=createId();if(kind==='content')p.contentId=createId();if(kind==='project')p.projectId=createId();if(kind==='source')p.source.revision++;
  if(kind==='publisher')p.publishedBy.id=createId();if(kind==='counts')p.mediaCount++;if(kind==='title')p.title='Another title';if(kind==='extra')Object.assign(p,{theme:'pop'});
  await expect(readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).rejects.toThrow();
 }
});
test('reads a contained crop with exact matching SHA and preserves the original source',async()=>{
 const f=await fixture(),screen=requireScreenshot(f.detail.draft.chapters[0]!.screens[0]!);screen.crop={x:.1,y:.1,width:.7,height:.7};
 const digest=await publicationDraftDigest(JSON.stringify(f.detail.draft));for(const p of [f.publication,f.detail.publication])p.source.draftDigest=digest;
 const before=JSON.stringify(f.detail);expect(await readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).toEqual(f.detail);expect(JSON.stringify(f.detail)).toBe(before);
});
test('rejects corrupt canonical bytes, strict grammar, navigation and unsafe projection even with matching SHA',async()=>{
 for(const kind of ['digest','extra','duplicate','broken','no-finish','projection','missing-start','title'] as const){
  const f=await fixture(),d=f.detail.draft,s=requireScreenshot(d.chapters[0]!.screens[0]!);
  if(kind==='digest')d.summary='Changed bytes';if(kind==='extra')Object.assign(s,{hidden:false});if(kind==='duplicate')s.id=d.chapters[0]!.id;
  if(kind==='broken')requireGuide(s.overlays[0]!).destination={type:'screen',screenId:createId()};if(kind==='no-finish')requireGuide(s.overlays[0]!).destination={type:'screen',screenId:s.id};
  if(kind==='projection'){s.crop={x:0,y:0,width:1e-14,height:1};requireGuide(s.overlays[0]!).point={x:5e-15,y:.5};}if(kind==='missing-start')d.chapters.unshift({id:createId(),title:'Empty',screens:[]});if(kind==='title')d.title='Other title';
  if(kind!=='digest'){const hash=await publicationDraftDigest(JSON.stringify(d));f.publication.source.draftDigest=hash;f.detail.publication.source.draftDigest=hash;Object.assign(f.publication,demoPublicationReadiness(d).counts);Object.assign(f.detail.publication,demoPublicationReadiness(d).counts);}
  await expect(readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).rejects.toThrow();
 }
});
test('freezes expected metadata before ignored transport, abort settles and late response cannot return data',async()=>{
 const f=await fixture();let resolve!:(value:unknown)=>void;
 const request:DemoPublicationRequest=<T>()=>new Promise<T>(r=>{resolve=r as (value:unknown)=>void;});
 const cancelled=new AbortController(),pending=readPrivateDemoPublication(f.publication,cancelled.signal,request);
 cancelled.abort();await expect(pending).rejects.toThrow();resolve(f.detail);
 const already=new AbortController();already.abort();await expect(readPrivateDemoPublication(f.publication,already.signal,f.request)).rejects.toThrow();expect(f.calls).toHaveLength(0);
 const active=new AbortController(),read=readPrivateDemoPublication(f.publication,active.signal,request);
 f.publication.source.revision++;resolve(f.detail);expect((await read).publication.source.revision).toBe(7);
});

test('derives distinct originals and all counts locally rather than trusting matching metadata',async()=>{
 const f=await fixture(),draft=f.detail.draft,first=requireScreenshot(draft.chapters[0]!.screens[0]!);
 const second=structuredClone(first);second.id=createId();second.overlays[0]!.id=createId();
 draft.chapters[0]!.screens.push(second);
 const digest=await publicationDraftDigest(JSON.stringify(draft));
 for(const publication of [f.publication,f.detail.publication]){
  Object.assign(publication,{screenCount:2,overlayCount:2,mediaCount:1});publication.source.draftDigest=digest;
 }
 expect((await readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).publication.mediaCount).toBe(1);
 for(const key of ['chapterCount','screenCount','overlayCount','mediaCount'] as const){
  f.publication[key]++;f.detail.publication[key]++;
  await expect(readPrivateDemoPublication(f.publication,new AbortController().signal,f.request)).rejects.toThrow();
  f.publication[key]--;f.detail.publication[key]--;
 }
 const extra:DemoPublicationRequest=async<T>()=>({...structuredClone(f.detail),appearance:{preset:'pop'}} as T);
 await expect(readPrivateDemoPublication(f.publication,new AbortController().signal,extra)).rejects.toThrow();
});
test('cancellation during pending canonical SHA settles without waiting for late crypto',async()=>{
 const f=await fixture();let entered!:()=>void,resolve!:(bytes:ArrayBuffer)=>void;
 const hashing=new Promise<void>(r=>{entered=r;});
 const digest=spyOn(crypto.subtle,'digest').mockImplementation(()=>{entered();return new Promise<ArrayBuffer>(r=>{resolve=r;});});
 try {
  const cancel=new AbortController(),read=readPrivateDemoPublication(f.publication,cancel.signal,f.request);
  await hashing;cancel.abort();await expect(read).rejects.toThrow('closed');resolve(new ArrayBuffer(32));
 }finally {digest.mockRestore();}
});
