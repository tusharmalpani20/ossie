import * as Y from 'yjs';

const invalid=()=>new Error('Invalid Text note native containers');
function identity(type:Y.AbstractType<any>){return type._item?[type._item.id.client,type._item.id.clock]:null;}
function itemIdentity(item:Y.Item){return [item.id.client,item.id.clock];}
function runs(type:Y.AbstractType<any>){
 const result:{client:number;clock:number;length:number;deleted:boolean;countable:boolean}[]=[];
 for(let item=type._start;item;item=item.right){
  const last=result.at(-1);
  // Encoding may split an Item without introducing any native effect.
  if(last&&last.client===item.id.client&&last.clock+last.length===item.id.clock&&last.deleted===item.deleted&&last.countable===item.countable)last.length+=item.length;
  else result.push({client:item.id.client,clock:item.id.clock,length:item.length,deleted:item.deleted,countable:item.countable});
 }
 return result;
}
function frozen(value:unknown):unknown{
 if(value instanceof Y.Map)return {identity:identity(value),fields:[...value._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({key,item:itemIdentity(item),deleted:item.deleted,value:frozen(value.get(key))}))};
 if(value instanceof Y.XmlText||value instanceof Y.XmlFragment){
  const attributes=value instanceof Y.XmlText||value instanceof Y.XmlElement
   ?[...value._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({key,item:itemIdentity(item),deleted:item.deleted,value:frozen(value.getAttribute(key))})):[];
  const children:{item:number[];deleted:boolean;value:unknown}[]=[];
  // Browser Undo scratch retains deleted types (gc:false); their descendants remain frozen too.
  for(let item=value._start;item;item=item.right)if(item.content instanceof Y.ContentType)children.push({item:itemIdentity(item),deleted:item.deleted,value:frozen(item.content.type)});
  return {identity:identity(value),attributes,runs:runs(value),...(value instanceof Y.XmlText?{value:value.toDelta()}:{...(value instanceof Y.XmlElement?{nodeName:value.nodeName}:{}),children})};
 }
 if(value instanceof Y.Text)return {identity:identity(value),runs:runs(value),value:value.toDelta()};
 if(value instanceof Y.AbstractType)throw invalid();
 return value&&typeof value==='object'?structuredClone(value):value;
}
/** Shared XML-aware retained ownership for Demo prose boundaries. */
export const frozenDemoNativeValue = frozen;

/** Visible prose can be repaired by native Undo; fields, roots and all hidden ownership remain frozen. */
export function nativeTextNoteBoundary(map:Y.Map<unknown>,hidden:boolean){
 const title=map.get('title'),body=map.get('body'),rect=map.get('rect');
 if(map.get('type')!=='text'||typeof map.get('id')!=='string'||typeof map.get('screenId')!=='string'||typeof map.get('deleted')!=='boolean'||map.get('enabled')!==true||
  !(title instanceof Y.Text)||title instanceof Y.XmlText||!(body instanceof Y.XmlFragment)||body instanceof Y.XmlElement||!(rect instanceof Y.Map))throw invalid();
 return {map:identity(map),fields:[...map._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>{
  const value=map.get(key);
  return {key,item:itemIdentity(item),deleted:item.deleted,value:!hidden&&(key==='title'||key==='body')?{identity:identity(value as Y.Text|Y.XmlFragment)}:frozen(value)};
 })};
}
