import * as Y from 'yjs';
import type {DemoCta,DemoCtaInput} from './draft-types';
import {DRAFT_MAX_ACTIONS,DRAFT_MAX_STATE_BYTES,draftId,draftString,invalidDraft,materializeDraft,materializeDemoCta,validateDemoCtaRect} from './draft-validation';
import {validateDemoGuideDestination} from './demo-guide-destination';
import {validateDemoGuidePlacement,type DemoGuidePlacement} from './demo-guide-operations';
import {DocumentMoveConflict} from './document-ordering';

export function validateDemoCtaInput(value:unknown):DemoCtaInput {
  if(!value||typeof value!=='object'||Array.isArray(value))return invalidDraft();
  const input=value as Record<string,unknown>,keys=['title','accessibleText','rect','destination','style'];
  if(Object.keys(input).length!==keys.length||Object.keys(input).some(key=>!keys.includes(key)))return invalidDraft();
  const label=(value:unknown)=>{
    const text=draftString(value,1,1000).trim();
    if(!text||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text))return invalidDraft();
    return text;
  };
  if(input.style!=='primary'&&input.style!=='neutral')return invalidDraft();
  return {title:label(input.title),accessibleText:label(input.accessibleText),rect:validateDemoCtaRect(input.rect),destination:validateDemoGuideDestination(input.destination),style:input.style};
}
export function initialDemoCta(id:string,input:DemoCtaInput):DemoCta {
  const p=validateDemoCtaInput(input);
  return {id:draftId(id),type:'cta',title:p.title,accessibleText:p.accessibleText,rect:p.rect,trigger:'click',enabled:true,destination:p.destination,style:p.style};
}
export function canonicalInitialDemoCta(id:string,input:DemoCtaInput){return JSON.stringify(initialDemoCta(id,input));}
function state(doc:Y.Doc,origin:object){
  if(!origin||typeof origin!=='object')return invalidDraft();
  const draft=materializeDraft(doc);if(draft.kind!=='demo')return invalidDraft();
  const root=doc.getMap('draft');
  return {draft,root,screens:root.get('screens') as Y.Map<Y.Map<unknown>>,overlays:root.get('overlays') as Y.Map<Y.Map<unknown>>};
}
function gap(doc:Y.Doc,raw:DemoGuidePlacement,origin:object){
  const current=state(doc,origin),placement=validateDemoGuidePlacement(raw);
  const screen=current.draft.chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.id===placement.screenId);
  if(!screen)throw new DocumentMoveConflict();
  // The existing order is shared by all Overlay kinds; adjacency never filters Guides.
  const ids=screen.overlays.map(overlay=>overlay.id),index=placement.nextGuideId===null?ids.length:ids.indexOf(placement.nextGuideId);
  if(index<0||(ids[index-1]??null)!==placement.previousGuideId||(ids[index]??null)!==placement.nextGuideId)throw new DocumentMoveConflict();
  return {...current,placement,index};
}
function insert(doc:Y.Doc,cta:DemoCta,placement:DemoGuidePlacement,index:number,origin:object){
  const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screens=root.get('screens') as Y.Map<Y.Map<unknown>>;
  doc.transact(()=>{
    overlays.set(cta.id,new Y.Map<unknown>([['id',cta.id],['type','cta'],['title',new Y.Text(cta.title)],['accessibleText',new Y.Text(cta.accessibleText)],['rect',new Y.Map(Object.entries(cta.rect))],['trigger','click'],['enabled',true],['destination',new Y.Map(Object.entries(cta.destination))],['style',cta.style],['screenId',placement.screenId],['deleted',false]]));
    (screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index,[cta.id]);
  },origin);
}
/** Validate the actual next native clock and retained byte budgets before caller writes. */
function preflight(doc:Y.Doc,change:(candidate:Y.Doc)=>void){
  const candidate=new Y.Doc({gc:doc.gc});
  try{
    Y.applyUpdate(candidate,Y.encodeStateAsUpdate(doc));candidate.clientID=doc.clientID;
    change(candidate);
    if(Y.encodeStateAsUpdate(candidate).byteLength>DRAFT_MAX_STATE_BYTES)return invalidDraft();
    materializeDraft(candidate);
  }finally{candidate.destroy();}
}
/** Semantic callers own authorization, revision/causal fences and atomic persistence. */
export function createDemoCta(doc:Y.Doc,id:string,input:DemoCtaInput,raw:DemoGuidePlacement,origin:object){
  const cta=initialDemoCta(id,input),{root,overlays,placement,index}=gap(doc,raw,origin);
  if(['overlays','screens','chapters'].some(key=>(root.get(key) as Y.Map<unknown>).has(id))||overlays.size>=DRAFT_MAX_ACTIONS)return invalidDraft();
  preflight(doc,candidate=>insert(candidate,cta,placement,index,origin));
  insert(doc,cta,placement,index,origin);return {cta,placement};
}
export function demoCtaRecords(doc:Y.Doc){
  const draft=materializeDraft(doc);if(draft.kind!=='demo')return [];
  const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>;
  return [...overlays].filter(([,map])=>map.get('type')==='cta').map(([id,map])=>({id,screenId:map.get('screenId') as string,deleted:map.get('deleted')===true,cta:materializeDemoCta(id,map)})).sort((a,b)=>a.id.localeCompare(b.id));
}
export function removeDemoCta(doc:Y.Doc,id:string,raw:DemoGuidePlacement,origin:object){
  const {draft,overlays,screens}=state(doc,origin),placement=validateDemoGuidePlacement(raw),map=overlays.get(draftId(id));
  const screen=draft.chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.id===placement.screenId),ids=screen?.overlays.map(overlay=>overlay.id)??[],index=ids.indexOf(id);
  if(!map||map.get('type')!=='cta'||map.get('deleted')!==false||map.get('screenId')!==placement.screenId||index<0||(ids[index-1]??null)!==placement.previousGuideId||(ids[index+1]??null)!==placement.nextGuideId)throw new DocumentMoveConflict();
  const cta=materializeDemoCta(id,map);
  preflight(doc,candidate=>{
    const root=candidate.getMap('draft');
    candidate.transact(()=>{
      (((root.get('screens') as Y.Map<Y.Map<unknown>>).get(placement.screenId)!.get('overlayOrder')) as Y.Array<string>).delete(index,1);
      (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!.set('deleted',true);
    },origin);
  });
  doc.transact(()=>{(screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).delete(index,1);map.set('deleted',true);},origin);
  return {cta,placement};
}
export function restoreDemoCta(doc:Y.Doc,id:string,raw:DemoGuidePlacement,origin:object){
  const {overlays,screens,placement,index}=gap(doc,raw,origin),map=overlays.get(draftId(id));
  if(!map||map.get('type')!=='cta'||map.get('deleted')!==true||map.get('screenId')!==placement.screenId)throw new DocumentMoveConflict();
  const cta=materializeDemoCta(id,map);
  preflight(doc,candidate=>{
    const root=candidate.getMap('draft');
    candidate.transact(()=>{
      (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!.set('deleted',false);
      (((root.get('screens') as Y.Map<Y.Map<unknown>>).get(placement.screenId)!.get('overlayOrder')) as Y.Array<string>).insert(index,[id]);
    },origin);
  });
  doc.transact(()=>{map.set('deleted',false);(screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index,[id]);},origin);
  return {cta,placement};
}
