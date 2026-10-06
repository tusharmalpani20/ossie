import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {createId} from '@ossie/shared';
import {nativeTextNoteBoundary} from './draft-demo-text-note-boundary';
function fixture(){
 const doc=new Y.Doc({gc:false}),body=new Y.XmlFragment(),paragraph=new Y.XmlElement('paragraph'),text=new Y.XmlText();text.insert(0,'Read project.',{bold:{}});paragraph.insert(0,[text]);body.insert(0,[paragraph]);
 const title=new Y.Text('Project'),rect=new Y.Map<unknown>([['x',.1],['y',.2],['width',.3],['height',.2]]),map=new Y.Map<unknown>([['id',createId()],['type','text'],['title',title],['body',body],['rect',rect],['enabled',true],['screenId',createId()],['deleted',false]]);
 doc.getMap('draft').set('note',map);return{doc,map,body,paragraph,text,title,rect};
}
test('visible title and XML prose, marks and transient invalid grammar retain an equal native boundary',()=>{
 const f=fixture();try{const before=nativeTextNoteBoundary(f.map,false);f.title.delete(0,f.title.length);f.text.insert(0,'Own ',{italic:{}});f.text.format(5,4,{bold:null});f.paragraph.setAttribute('temporary-invalid','literal');expect(nativeTextNoteBoundary(f.map,false)).toEqual(before);expect(f.title.toString()).toBe('');expect(f.text.toDelta()).not.toEqual([{insert:'Read project.',attributes:{bold:{}}}]);}finally{f.doc.destroy();}
});
test.each(['title','body','rect','map'])('visible %s root replacement changes boundary even when payload is equal',kind=>{
 const f=fixture();try{const before=nativeTextNoteBoundary(f.map,false),projection=f.map.toJSON();let map=f.map;if(kind==='map'){map=f.map.clone();f.doc.getMap('draft').set('note',map);}else f.map.set(kind,(f.map.get(kind) as Y.Map<unknown>|Y.Text|Y.XmlFragment).clone());expect(map.toJSON()).toEqual(projection);expect(nativeTextNoteBoundary(map,false)).not.toEqual(before);}finally{f.doc.destroy();}
});
test.each(['x','y','width','height','id','type','screenId','enabled','deleted','removed-key'])('visible %s native field ownership remains frozen through equal values',key=>{
 const f=fixture();try{const before=nativeTextNoteBoundary(f.map,false),projection=f.map.toJSON();if(key==='removed-key'){f.rect.set('temporary',.2);f.rect.delete('temporary');}else if(['x','y','width','height'].includes(key))f.rect.set(key,f.rect.get(key));else f.map.set(key,f.map.get(key));expect(f.map.toJSON()).toEqual(projection);expect(nativeTextNoteBoundary(f.map,false)).not.toEqual(before);}finally{f.doc.destroy();}
});
test.each(['prose','title','marks','element-attribute','text-attribute','element','text','temporary-descendant'])('hidden equal %s XML/text effects change the native boundary',kind=>{
 const f=fixture();try{const before=nativeTextNoteBoundary(f.map,true),projection=f.map.toJSON();
  if(kind==='prose'){f.text.insert(0,'temporary');f.text.delete(0,9);}else if(kind==='title'){f.title.insert(0,'temporary');f.title.delete(0,9);}
  else if(kind==='marks'){f.text.format(0,4,{italic:{}});f.text.format(0,4,{italic:null});}
  else if(kind==='element-attribute'){f.paragraph.setAttribute('temporary','literal');f.paragraph.removeAttribute('temporary');}
  else if(kind==='text-attribute'){f.text.setAttribute('temporary','literal');f.text.removeAttribute('temporary');}
  else if(kind==='element'){const p=f.paragraph.clone();f.body.delete(0,1);f.body.insert(0,[p]);}
  else if(kind==='text'){const t=f.text.clone();f.paragraph.delete(0,1);f.paragraph.insert(0,[t]);}
  else{f.paragraph.insert(1,[new Y.XmlElement('paragraph')]);f.paragraph.delete(1,1);}
  expect(f.map.toJSON()).toEqual(projection);expect(nativeTextNoteBoundary(f.map,true)).not.toEqual(before);
 }finally{f.doc.destroy();}
});
test('hidden XML also freezes edits inside an already removed retained descendant',()=>{
 const f=fixture();try{f.body.delete(0,1);const before=nativeTextNoteBoundary(f.map,true),projection=f.map.toJSON();f.text.insert(0,'Retained');expect(f.map.toJSON()).toEqual(projection);expect(nativeTextNoteBoundary(f.map,true)).not.toEqual(before);}finally{f.doc.destroy();}
});
test('harmless native Item splits leave the hidden boundary equal before cleanup merges them',()=>{
 const f=fixture();try{const before=nativeTextNoteBoundary(f.map,true);let run=f.text._start;while(run&&!run.countable)run=run.right;if(!run)throw Error('Invalid fixture');const item=run;
  // Pinned Yjs uses this split when a decoded update addresses a clock inside an existing Item.
  f.doc.transact(transaction=>{Y.getItemCleanStart(transaction,Y.createID(item.id.client,item.id.clock+3));expect(item.length).toBe(3);expect(nativeTextNoteBoundary(f.map,true)).toEqual(before);});
  expect(nativeTextNoteBoundary(f.map,true)).toEqual(before);
 }finally{f.doc.destroy();}
});
test.each(['xml-title','element-body','wrong-type','unmanaged','missing-field'])('boundary rejects %s native containers and records',kind=>{
 const f=fixture();try{if(kind==='xml-title')f.map.set('title',new Y.XmlText('Project'));else if(kind==='element-body')f.map.set('body',new Y.XmlElement('paragraph'));else if(kind==='wrong-type')f.map.set('type','guide');else if(kind==='unmanaged')f.map.delete('screenId');else f.map.delete('title');expect(()=>nativeTextNoteBoundary(f.map,false)).toThrow();expect(()=>nativeTextNoteBoundary(f.map,true)).toThrow();}finally{f.doc.destroy();}
});
