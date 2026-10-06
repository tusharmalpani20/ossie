import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId} from '@ossie/shared';
import {assertFrozenDemoHighlights} from './collaboration-demo-highlight-records';
import {changedDemoScreens} from './collaboration-demo-screen-causality';
import {collaborationScratch} from './collaboration-store';
import {assertRawDraftRecords} from './collaboration-records';
import {supportedCollaborationChange} from './collaboration-differences';

function fixture(){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildCaptureDraft('demo','Explain the workspace','',[{assetId:createId(),width:1200,height:750,instruction:'Open workspace',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screen=[...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!;
 const id=createId(),highlight=new Y.Map<unknown>([['id',id],['type','highlight'],['title',new Y.Text('Website redesign')],['tooltip',new Y.Text('Choose the current project.')],['rect',new Y.Map<unknown>([['x',.1],['y',.2],['width',.3],['height',.15]])],['style','outline'],['intensity','medium'],['color','highlight'],['enabled',true],['screenId',screen.get('id')],['deleted',false]]);
 overlays.set(id,highlight);(screen.get('overlayOrder') as Y.Array<string>).push([id]);
 return {doc,highlight,overlays,screen,id,guide:[...overlays.values()].find(v=>v.get('type')==='guide')!,state:()=>({state:Y.encodeStateAsUpdate(doc)})};
}
test('unrelated native Guide labels preserve the frozen visual Highlight',()=>{
 const f=fixture();try{const before=f.state();(f.guide.get('title') as Y.Text).insert(0,'Peer ');expect(()=>assertFrozenDemoHighlights(before,f.state())).not.toThrow();}finally{f.doc.destroy();}
});
test('raw Highlight visual, label, membership and container changes require semantic admission',()=>{
 for(const field of ['title','tooltip','rect','style','intensity','color','screenId','deleted','enabled','addition','removal','container']){
  const f=fixture();try{const before=f.state();
   if(field==='title'||field==='tooltip')(f.highlight.get(field) as Y.Text).insert(0,'Raw ');
   else if(field==='rect')(f.highlight.get('rect') as Y.Map<number>).set('x',.2);
   else if(field==='addition')f.overlays.set(createId(),new Y.Map([['type','highlight']]));
   else if(field==='removal')f.overlays.delete(f.id);
   else if(field==='container')f.highlight.set('title',new Y.Text('Website redesign'));
   else f.highlight.set(field,field==='screenId'?createId():field==='deleted'?true:field==='enabled'?false:field==='style'?'scrim':field==='color'?'primary':'high');
   expect(()=>assertFrozenDemoHighlights(before,f.state())).toThrow('unsupported structure');
  }finally{f.doc.destroy();}
 }
});
test('equal visual values and deleted label runs cannot conceal a raw round trip',()=>{
 for(const field of ['rect','style','tooltip','deletedKey']){
  const f=fixture();try{const before=f.state();f.doc.transact(()=>{
   if(field==='rect'){const r=f.highlight.get('rect') as Y.Map<number>;r.set('width',.4);r.set('width',.3);}
   else if(field==='style'){f.highlight.set('style','scrim');f.highlight.set('style','outline');}
   else if(field==='deletedKey'){f.highlight.set('temporary',true);f.highlight.delete('temporary');}
   else{const text=f.highlight.get('tooltip') as Y.Text;text.insert(0,'Raw ');text.delete(0,4);}
  });expect(()=>assertFrozenDemoHighlights(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
 }
});
test('hidden Highlight fields and equal scalar ownership remain frozen',()=>{
 const f=fixture();try{f.highlight.set('deleted',true);const before=f.state();f.highlight.set('color','highlight');expect(()=>assertFrozenDemoHighlights(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
});
test('unchanged visual Highlight is safe in retained parent Screen causality',()=>{
 const f=fixture();try{const before=f.state();expect(changedDemoScreens(before,f.state())).toEqual([]);}finally{f.doc.destroy();}
});
test('equal Highlight rectangle and emphasis round trips remain parent Screen effects',()=>{
 for(const field of ['rect','intensity']){
  const f=fixture();try{const before=f.state();f.doc.transact(()=>{
   if(field==='rect'){const rect=f.highlight.get('rect') as Y.Map<number>;rect.set('x',.2);rect.set('x',.1);}
   else{f.highlight.set('intensity','high');f.highlight.set('intensity','medium');}
  });expect(changedDemoScreens(before,f.state())).toEqual([f.screen.get('id') as string]);}finally{f.doc.destroy();}
 }
});
test('full raw Draft admission freezes Highlight payload while preserving unrelated labels',()=>{
 const f=fixture();try{
  const before=collaborationScratch(f.state().state);
  (f.guide.get('title') as Y.Text).insert(0,'Peer ');
  const peer=collaborationScratch(f.state().state);
  expect(()=>assertRawDraftRecords(before,peer)).not.toThrow();
  expect(supportedCollaborationChange(before.draft,peer.draft)).toBe(true);
  f.highlight.set('style','scrim');
  const changed=collaborationScratch(f.state().state);
  expect(()=>assertRawDraftRecords(peer,changed)).toThrow('unsupported structure');
  expect(supportedCollaborationChange(peer.draft,changed.draft)).toBe(false);
 }finally{f.doc.destroy();}
});
