import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft } from './index';
import type { DemoDraft, DemoScreenshotScreen } from './draft-types';
import { createDemoCta } from './demo-cta-lifecycle';
import { createDemoHighlight } from './demo-highlight-model';
import { createDemoTextNote } from './demo-text-note-model';
import { initialDemoCard, createDemoCardNative } from './demo-card-model';
import { draftBodyToNative } from './draft-body-canonical';
import { DRAFT_MAX_STATE_BYTES } from './draft-validation';
import { setDemoScreenCrop, restoreDemoScreenCrop, demoCropAffectedOverlays } from './demo-screen-crop';

const area = { x: .25, y: .2, width: .5, height: .6 }, other = { x: .1, y: .1, width: .7, height: .8 };
function fixture(gc = false) {
  const doc = new Y.Doc({gc});
  Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', 'Unrelated summary', [{assetId:createId(),width:800,height:450,instruction:'Outside crop Guide',altText:'Original image',sourceUrl:null,click:{x:.05,y:.95}}]).state);
  const root = doc.getMap('draft');
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const screen = (): DemoScreenshotScreen => { const s=draft().chapters[0]!.screens[0]!; if('cardKind' in s)throw Error('Expected screenshot');return s; };
  const id=screen().id, maps=root.get('screens') as Y.Map<Y.Map<unknown>>, map=maps.get(id)!, overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>;
  let previous=screen().overlays[0]!.id;
  const cta=createId();createDemoCta(doc,cta,{title:'CTA',accessibleText:'Continue',rect:{x:.05,y:.1,width:.9,height:.8},style:'primary',destination:{type:'finish'}},{screenId:id,previousOverlayId:previous,nextOverlayId:null},{});previous=cta;
  const highlight=createId();createDemoHighlight(doc,highlight,{title:'Highlight',tooltip:'Literal tooltip',rect:{x:.1,y:.1,width:.8,height:.8},style:'outline',intensity:'medium',color:'highlight'},{screenId:id,previousOverlayId:previous,nextOverlayId:null},{});previous=highlight;
  const noteId=createId();
  createDemoTextNote(doc,noteId,{title:'Text note',rect:{x:.2,y:.2,width:.6,height:.5}},{screenId:id,previousOverlayId:previous,nextOverlayId:null},{});
  overlays.get(noteId)!.set('body',draftBodyToNative({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Keep exact rich prose',marks:[{type:'bold'}]}]}]}));
  return {doc,root,id,map,maps,overlays,draft,screen};
}
function unchanged(doc:Y.Doc, run:()=>unknown) { const bytes=Y.encodeStateAsUpdate(doc);expect(run).toThrow();expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes); }

test('set, change, clear and inverse retain literal absence and full screenshot payloads', () => {
  const f=fixture();try {
    const original=f.screen();expect(Object.hasOwn(original,'crop')).toBe(false);
    const set=setDemoScreenCrop(f.doc,f.id,original,area,{});
    expect(set).toEqual({before:original,after:{...original,crop:area}});expect(f.screen()).toEqual(set.after);
    const change=setDemoScreenCrop(f.doc,f.id,set.after,other,{});
    expect(change.after).toEqual({...original,crop:other});expect(f.screen()).toEqual(change.after);
    restoreDemoScreenCrop(f.doc,f.id,change.after,set.after,{});expect(f.screen()).toEqual(set.after);
    const clear=setDemoScreenCrop(f.doc,f.id,f.screen(),null,{});
    expect(clear.after).toEqual(original);expect(f.map.has('crop')).toBe(false);
    restoreDemoScreenCrop(f.doc,f.id,clear.after,set.after,{});expect(f.screen()).toEqual(set.after);
    restoreDemoScreenCrop(f.doc,f.id,set.after,original,{});expect(f.screen()).toEqual(original);expect(f.map.has('crop')).toBe(false);
    const full={x:0,y:0,width:1,height:1};
    expect(setDemoScreenCrop(f.doc,f.id,original,full,{}).after.crop).toEqual(full);expect(f.map.has('crop')).toBe(true);
  }finally{f.doc.destroy();}
});

test('crop owns only its copied literal field, preserving native containers, all overlay geometry and summary', () => {
  const f=fixture();try {
    const original=f.screen(), refs=new Map<string,unknown>();
    for(const [key,value]of f.root.entries())refs.set('root:'+key,value);
    for(const [key,value]of f.map.entries())refs.set('screen:'+key,value);
    for(const [id,map]of f.overlays.entries()){refs.set('overlay:'+id,map);for(const[key,value]of map.entries())refs.set(id+':'+key,value);}
    const summary=f.root.get('summary') as Y.Text;summary.insert(summary.length,' edited independently');
    const input={...area},origin={},events:unknown[]=[];f.doc.on('afterTransaction',t=>events.push(t.origin));
    const result=setDemoScreenCrop(f.doc,f.id,original,input,origin);
    expect(events).toEqual([origin]);expect(f.screen().overlays).toEqual(original.overlays);expect(f.screen().overlays.map(o=>o.type)).toEqual(['guide','cta','highlight','text']);
    expect(f.map.get('crop')).not.toBe(input);input.x=.9;result.after.crop!.y=.9;
    expect(f.map.get('crop')).toEqual(area);expect(f.screen().crop).toEqual(area);
    for(const[key,value]of f.root.entries())expect(value).toBe(refs.get('root:'+key));
    for(const[key,value]of f.map.entries())if(key!=='crop')expect(value).toBe(refs.get('screen:'+key));
    for(const[id,map]of f.overlays.entries()){expect(map===refs.get('overlay:'+id)).toBe(true);for(const[key,value]of map.entries())expect(value).toBe(refs.get(id+':'+key));}
    expect(f.draft().summary).toBe('Unrelated summary edited independently');
    expect(original.overlays[0]!.type==='guide'&&original.overlays[0]!.point).toEqual({x:.05,y:.95});
  }finally{f.doc.destroy();}
});

test('invalid crop, stale full source, no-op and invalid inverse refuse without changing bytes', () => {
  const f=fixture();try {
    const original=f.screen();
    for(const value of [undefined,{}, {...area,extra:true},{...area,x:-.1},{...area,width:0},{...area,height:Infinity},{...area,x:1,width:Number.MIN_VALUE},{...area,width:1}] ) unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,original,value as typeof area,{}));
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,original,null,{}));
    const changed=setDemoScreenCrop(f.doc,f.id,original,area,{}).after;
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,changed,{...area},{}));
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,original,other,{}));
    unchanged(f.doc,()=>restoreDemoScreenCrop(f.doc,f.id,changed,changed,{}));
    for(const patch of [{title:'Different title'},{assetId:createId()},{width:801},{overlays:[]},{crop:{...area,width:0}},{extra:true}])unchanged(f.doc,()=>restoreDemoScreenCrop(f.doc,f.id,changed,{...original,...patch} as DemoScreenshotScreen,{}));
    (f.map.get('title') as Y.Text).insert(0,'Peer ');
    unchanged(f.doc,()=>restoreDemoScreenCrop(f.doc,f.id,changed,original,{}));
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,f.screen(),other,null as unknown as object));
  }finally{f.doc.destroy();}
});

test('hidden screenshots and both screenshot-free card kinds refuse unchanged', () => {
  const f=fixture();try {
    const original=f.screen();f.map.set('deleted',true);
    const chapter=(f.root.get('chapters') as Y.Map<Y.Map<unknown>>).values().next().value!;
    (chapter.get('screenOrder') as Y.Array<string>).delete(0,1);
    expect(f.draft().chapters[0]!.screens).toEqual([]);
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,original,area,{}));
    for(const cardKind of ['welcome','finish'] as const){
      const card=initialDemoCard(createId(),createId(),{title:'Card',cardKind,body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Continue',accessibleText:'Continue',destination:{type:'finish'},style:'primary'}}),native=createDemoCardNative(card);
      f.maps.set(card.id,native.screen);f.overlays.set(card.overlays[0].id,native.action);(chapter.get('screenOrder') as Y.Array<string>).push([card.id]);
      expect(f.draft().chapters[0]!.screens.some(screen=>screen.id===card.id)).toBe(true);
      unchanged(f.doc,()=>setDemoScreenCrop(f.doc,card.id,card,area,{}));unchanged(f.doc,()=>restoreDemoScreenCrop(f.doc,card.id,card,original,{}));
    }
  }finally{f.doc.destroy();}
});

test('schema and exact encoded budget preflight reject before any caller transaction', () => {
  const f=fixture();try {
    const original=f.screen(),summary=f.root.get('summary') as Y.Text;
    const count=DRAFT_MAX_STATE_BYTES-Y.encodeStateAsUpdate(f.doc).byteLength-48;
    summary.insert(summary.length,'x'.repeat(count));summary.delete('Unrelated summary'.length,count);
    const before=Y.encodeStateAsUpdate(f.doc);expect(before.byteLength).toBeLessThanOrEqual(DRAFT_MAX_STATE_BYTES);
    // Independently construct the exact next native update to establish the boundary.
    const candidate=new Y.Doc({gc:false});try{Y.applyUpdate(candidate,before);candidate.clientID=f.doc.clientID;(candidate.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.id)!.set('crop',{...area});expect(Y.encodeStateAsUpdate(candidate).byteLength).toBeGreaterThan(DRAFT_MAX_STATE_BYTES);}finally{candidate.destroy();}
    let transactions=0;f.doc.on('afterTransaction',()=>transactions++);
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,original,area,{}));expect(transactions).toBe(0);
  }finally{f.doc.destroy();}
  const invalid=fixture();try{const expected=invalid.screen();invalid.root.set('unsupported',true);unchanged(invalid.doc,()=>setDemoScreenCrop(invalid.doc,invalid.id,expected,area,{}));}finally{invalid.doc.destroy();}
});

test('confirmed crop removes exactly the affected four overlay kinds in one transaction and Undo restores retained content', () => {
  const f=fixture();try {
    const before=f.screen(), ids=before.overlays.map(o=>o.id), refs=new Map([...f.overlays].map(([id,map])=>[id,map]));
    const origins:unknown[]=[];const origin={};f.doc.on('afterTransaction',t=>origins.push(t.origin));
    const result=setDemoScreenCrop(f.doc,f.id,before,area,origin,ids);
    expect(result.after.overlays).toEqual([]);expect(result.after.crop).toEqual(area);expect(origins).toEqual([origin]);
    for(const id of ids){expect(f.overlays.get(id)).toBe(refs.get(id));expect(f.overlays.get(id)!.get('deleted')).toBe(true);}
    restoreDemoScreenCrop(f.doc,f.id,result.after,before,{});
    expect(f.screen()).toEqual(before);
    for(const id of ids)expect(f.overlays.get(id)).toBe(refs.get(id));
    restoreDemoScreenCrop(f.doc,f.id,before,result.after,{});expect(f.screen()).toEqual(result.after);
  }finally{f.doc.destroy();}
});

test('confirmed removal rejects a partial, extra, duplicate or stale list before changing any bytes', () => {
  const f=fixture();try {
    const before=f.screen(),ids=before.overlays.map(o=>o.id);
    for(const list of [[],ids.slice(1),[...ids,createId()],[...ids,ids[0]!]])unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,before,area,{},list));
    unchanged(f.doc,()=>setDemoScreenCrop(f.doc,f.id,before,null,{},ids));
    const result=setDemoScreenCrop(f.doc,f.id,before,area,{},ids);
    (f.overlays.get(ids[0]!)!.get('title') as Y.Text).insert(0,'Peer ');
    unchanged(f.doc,()=>restoreDemoScreenCrop(f.doc,f.id,result.after,before,{}));
  }finally{f.doc.destroy();}
});


test('affected detection keeps boundary-touching geometry and includes partial or fully excluded rectangles', () => {
  const f=fixture();try {
    const screen=f.screen();
    expect(demoCropAffectedOverlays(screen,null)).toEqual([]);
    expect(demoCropAffectedOverlays(screen,{x:0,y:0,width:1,height:1})).toEqual([]);
    expect(demoCropAffectedOverlays(screen,area).map(overlay=>overlay.type)).toEqual(['guide','cta','highlight','text']);
    const guide=screen.overlays[0]!;if(guide.type!=='guide')throw Error('Guide');
    const onEdge={...screen,overlays:[{...guide,point:{x:.25,y:.2}}]};
    expect(demoCropAffectedOverlays(onEdge,area)).toEqual([]);
  }finally{f.doc.destroy();}
});
