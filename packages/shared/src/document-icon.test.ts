import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,decodeDraft} from './draft';
import {buildDuplicateDraft} from './draft-duplication';
import * as validation from './draft-validation';
const valid=(value:unknown)=>(validation as any).validateDocumentIcon(value);
const emoji=['🐙','❤️','🇮🇳','1️⃣','👍🏽','👩🏽‍💻','👨‍👩‍👧‍👦','🏳️‍🌈','🫩'];
test('Document icon accepts one complete literal emoji sequence, never prose or partial joins',()=>{
 expect(valid(null)).toBeNull();for(const icon of emoji)expect(valid(icon)).toBe(icon);
 for(const icon of [undefined,{},new String('🐙'),[],1,'','🐙🐙','Article','1',' #️⃣','🐙 ','❤','🐙\0','\ud800','👩\u200d🐙','👍🏽🏽','🐙'.repeat(40)])expect(()=>valid(icon)).toThrow(validation.DraftValidationError);
});
test('saved icon native roundtrip and independent duplication preserve accepted sequences and default absence',()=>{
 for(const icon of emoji){const doc=new Y.Doc(),copyDoc=new Y.Doc();try{
  const initial=buildBlankDraft('document','Research guide','Summary');expect((initial.canonical as any).icon).toBeNull();Y.applyUpdate(doc,initial.state);
  doc.getMap('draft').set('icon',icon);expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon});
  const copied=buildDuplicateDraft(Y.encodeStateAsUpdate(doc),'Independent guide');Y.applyUpdate(copyDoc,copied.state);expect(copied.canonical).toMatchObject({icon});
  copyDoc.getMap('draft').set('icon','📚');expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon});
  doc.getMap('draft').set('icon',null);expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:null});
 }finally{doc.destroy();copyDoc.destroy();}}
});
test('Demo cannot acquire a Document icon field',()=>{
 const doc=new Y.Doc();try{Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);doc.getMap('draft').set('icon','🐙');expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow(validation.DraftValidationError);}finally{doc.destroy();}
});
