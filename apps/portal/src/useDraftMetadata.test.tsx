import {expect,test} from 'bun:test';
import {useRef} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {DraftMetadataReview} from './draft-metadata-actions';
import {sameMetadataReview,useDraftMetadata} from './useDraftMetadata';
import {DraftMetadataEditor} from './DraftMetadataEditor';
function fixture(){
 let saved={contentId:'document',generation:1,roomIdentity:1,value:{locale:'en',tags:[]},
  identity:{locale:{client:1,clock:1},tagsField:{client:1,clock:2},tagsContainer:{client:1,clock:2},runs:[]}} as DraftMetadataReview;
 let edits=0;
 return {actions:{getMetadata:()=>saved,editMetadata(){edits++;return true;}},replace(value:Partial<DraftMetadataReview>){saved={...saved,...value};},edits:()=>edits};
}
test('metadata review equality includes native room identity',()=>{
 const f=fixture(),saved=f.actions.getMetadata();expect(sameMetadataReview(saved,{...saved,roomIdentity:2})).toBe(false);
});
for(const mode of ['actor','project','content','room'] as const)test(`${mode} replacement masks proposal synchronously and refuses old callbacks`,()=>{
 const f=fixture();let renders=0,old:ReturnType<typeof useDraftMetadata>|null=null;
 function Harness(){
  renders++;if(renders===2){if(mode==='content')f.replace({contentId:'other'});if(mode==='room')f.replace({roomIdentity:2});}
  const metadata=useDraftMetadata(f.actions,{scopeKey:(mode==='actor'||mode==='project')&&renders>1?'replacement':'original'}),ran=useRef(false);
  if(!ran.current){ran.current=true;old=metadata;metadata.change('tagsText','Private old proposal');}
  if(renders>1){expect(metadata.proposal).toBeNull();expect(metadata.pending).toBe(false);expect(metadata.hasProposals()).toBe(false);
   old!.change('tagsText','Old event');old!.reviewCurrent();expect(old!.apply()).toBe(false);expect(metadata.hasProposals()).toBe(false);}
  return <DraftMetadataEditor saved={f.actions.getMetadata()} metadata={metadata} disabled={false}/>;
 }
 const html=renderToStaticMarkup(<Harness/>);expect(html).not.toContain('Private old proposal');expect(html).not.toContain('Old event');expect(f.edits()).toBe(0);
});
test('generation rollover retains original proposal but change and fresh review cannot rebase it',()=>{
 const f=fixture();let renders=0;
 function Harness(){renders++;if(renders===2)f.replace({generation:2,roomIdentity:2});const metadata=useDraftMetadata(f.actions),ran=useRef(false);
  if(!ran.current){ran.current=true;metadata.change('tagsText','Original proposal');}
  if(renders>1){metadata.change('tagsText','Rewritten proposal');metadata.reviewCurrent();expect(metadata.apply()).toBe(false);
   expect(metadata.proposal?.tagsText).toBe('Original proposal');expect(metadata.proposal?.review.generation).toBe(1);expect(metadata.proposal?.review.roomIdentity).toBe(1);}
  return <DraftMetadataEditor saved={f.actions.getMetadata()} metadata={metadata} disabled={false}/>;
 }
 const html=renderToStaticMarkup(<Harness/>);expect(html).toContain('Draft generation changed');expect(html).toContain('Original proposal');expect(html).not.toContain('Rewritten proposal');expect(f.edits()).toBe(0);
});
test('same-room peer changes retain proposal and permit only explicit fresh review',()=>{
 const f=fixture();function Harness(){const metadata=useDraftMetadata(f.actions),ran=useRef(false);if(!ran.current){ran.current=true;
  metadata.change('tagsText','Local');const saved=f.actions.getMetadata();f.replace({value:{locale:'fr',tags:['Peer']},identity:{...saved.identity,locale:{client:2,clock:7}}});
  expect(metadata.apply()).toBe(false);metadata.reviewCurrent();expect(metadata.apply()).toBe(true);
 }return <span>Done</span>;}
 renderToStaticMarkup(<Harness/>);expect(f.edits()).toBe(1);
});
test('room replacement before another render invalidates Apply and deferred focus scope',()=>{
 const f=fixture();function Harness(){const metadata=useDraftMetadata(f.actions),ran=useRef(false);if(!ran.current){ran.current=true;
  metadata.change('tagsText','Local');f.replace({roomIdentity:2});expect(metadata.isCurrentScope()).toBe(false);metadata.reviewCurrent();metadata.change('tagsText','Old event');expect(metadata.apply()).toBe(false);
 }return <span>Done</span>;}
 renderToStaticMarkup(<Harness/>);expect(f.edits()).toBe(0);
});
test('retired callbacks cannot discard a replacement scope proposal',()=>{
 const f=fixture();let renders=0,old:ReturnType<typeof useDraftMetadata>|null=null;
 function Harness(){renders++;const metadata=useDraftMetadata(f.actions,{scopeKey:renders===1?'old actor':'new actor'}),ran=useRef(false);
  if(!ran.current){ran.current=true;old=metadata;metadata.change('tagsText','Old private');}
  if(renders===2){metadata.change('tagsText','New local');old!.discard();old!.change('tagsText','Old event');expect(old!.apply()).toBe(false);expect(metadata.hasProposals()).toBe(true);}
  return <span>{metadata.proposal?.tagsText}</span>;
 }expect(renderToStaticMarkup(<Harness/>)).toContain('New local');expect(f.edits()).toBe(0);
});
