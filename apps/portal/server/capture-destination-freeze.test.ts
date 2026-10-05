import {expect,test} from 'bun:test';
import {buildBlankDraft,buildCaptureDraft,decodeDraft,type CaptureDestination,type DraftKind} from '@ossie/shared';
import {ApiError} from './core';
import type {CaptureReviewSource} from './capture-destination-source';
import {prepareCaptureDestinationFreeze} from './capture-destination-freeze';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const projectId=id(1),contentId=id(2);
function fixture(kind:DraftKind,empty=false){
 const actions=[' Before ',' After '].map((instruction,i)=>({assetId:id(10+i),width:800,height:600,instruction,
  altText:'Private alt',sourceUrl:'https://example.test/private',click:{x:.25,y:.75}}));
 const base=empty?buildBlankDraft(kind,' Target ','Private summary'):buildCaptureDraft(kind,' Target ','Private summary',actions);
 const draft=decodeDraft(base.state),parent=draft.kind==='document'?draft.sections[0]!:draft.chapters[0]!;
 const ids=draft.kind==='document'?draft.sections[0]!.blocks.map(b=>b.id):draft.chapters[0]!.screens.map(s=>s.id);
 const source:CaptureReviewSource={content:{id:contentId,projectId,kind,title:draft.title,generation:2,revision:17},state:base.state,schemaVersion:1};
 return{source,parent,ids,draft};
}
function target(kind:DraftKind,parent:string,previous:string|null,next:string|null):Extract<CaptureDestination,{type:'existing'}>{
 const common={type:'existing' as const,contentId,expectedGeneration:2,expectedRevision:17};
 return kind==='document'?{...common,kind,placement:{sectionId:parent,previousBlockId:previous,nextBlockId:next}}
  :{...common,kind,placement:{chapterId:parent,previousScreenId:previous,nextScreenId:next}};
}
function rejects(source:CaptureReviewSource,destination:unknown,status:number,project=projectId){
 try{prepareCaptureDestinationFreeze(source,project,destination);throw new Error('Expected rejection');}
 catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();}
}

test('both-kind freeze preparation binds every exact saved gap and retains copied native metadata without private source payloads',()=>{
 for(const kind of ['document','demo'] as const){
  for(const empty of [false,true]){
   const f=fixture(kind,empty),before=new Uint8Array(f.source.state),canonical=JSON.stringify(f.draft);
   for(let i=0;i<=f.ids.length;i++){
    const destination=target(kind,f.parent.id,f.ids[i-1]??null,f.ids[i]??null),wire=JSON.stringify(destination);
    const result=prepareCaptureDestinationFreeze(f.source,projectId,destination);
    expect(result.destination).toEqual(destination);expect(result.destination).not.toBe(destination);expect(JSON.stringify(destination)).toBe(wire);
    expect(result.review.content).toEqual(f.source.content);expect(result.review.content).not.toBe(f.source.content);
    expect(result.review.gap.parent).toEqual({id:f.parent.id,title:f.parent.title,position:1});expect(result.review.gap.position).toBe(i+1);
    expect(result.review.gap.previous?.id??null).toBe(f.ids[i-1]??null);expect(result.review.gap.next?.id??null).toBe(f.ids[i]??null);
    expect(JSON.stringify(result)).not.toMatch(/Private summary|Private alt|assetId|sourceUrl|overlays|annotations/);
    result.review.content.title='Caller changed copy';expect(f.source.content.title).toBe(f.draft.title);
    expect(f.source.state).toEqual(before);expect(JSON.stringify(decodeDraft(f.source.state))).toBe(canonical);
   }
  }
 }
});

test('wrong or stale Content/source/fences and nonadjacent or absent gaps cannot become an alternate frozen destination',()=>{
 for(const kind of ['document','demo'] as const){
  const f=fixture(kind),destination=target(kind,f.parent.id,f.ids[0]!,f.ids[1]!);
  for(const metadata of [{...f.source.content,revision:18},{...f.source.content,generation:3}])rejects({...f.source,content:metadata},destination,409);
  for(const source of [{...f.source,content:{...f.source.content,id:id(99)}},{...f.source,content:{...f.source.content,projectId:id(99)}},
   {...f.source,content:{...f.source.content,title:'Wrong saved title'}},{...f.source,schemaVersion:2},{...f.source,state:new Uint8Array([1,2])},
   {...f.source,state:fixture(kind==='document'?'demo':'document').source.state}])rejects(source,destination,503);
  rejects(f.source,target(kind,id(99),f.ids[0]!,f.ids[1]!),409);
  rejects(f.source,target(kind,f.parent.id,null,f.ids[1]!),409);
  rejects(f.source,target(kind,f.parent.id,f.ids[0]!,null),409);
  rejects(f.source,target(kind,f.parent.id,f.ids[0]!,id(99)),409);
  for(const malformed of [null,{},[],{type:'new',kind},{...destination,title:'Rename'},{...destination,expectedRevision:0}])rejects(f.source,malformed,422);
 }
});
