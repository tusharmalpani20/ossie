import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft} from '@ossie/shared';
import {collaborationScratch} from './collaboration-store';
import {supportedCollaborationChange} from './collaboration-differences';
import {assertRawDraftRecords} from './collaboration-records';
test('saved-contract prerequisite keeps changed icons unsupported before guarded authoring admission',()=>{
 const doc=new Y.Doc();try{const initial=buildBlankDraft('document','Guide','');Y.applyUpdate(doc,initial.state);const before=collaborationScratch(initial.state);
 doc.getMap('draft').set('icon','🐙');const after=collaborationScratch(Y.encodeStateAsUpdate(doc));expect(supportedCollaborationChange(before.draft,after.draft)).toBe(false);expect(()=>assertRawDraftRecords(before,after)).toThrow();
 }finally{doc.destroy();}
});
for(const mode of ['equal','away-back'] as const)test(`saved-contract icon ${mode} ownership rewrite stays frozen`,()=>{
 const doc=new Y.Doc();try{const initial=buildBlankDraft('document','Guide','');Y.applyUpdate(doc,initial.state);const before=collaborationScratch(initial.state),root=doc.getMap('draft');
 if(mode==='away-back')root.set('icon','🐙');root.set('icon',null);const after=collaborationScratch(Y.encodeStateAsUpdate(doc));
 expect(after.draft).toEqual(before.draft);expect(()=>assertRawDraftRecords(before,after)).toThrow();
 }finally{doc.destroy();}
});
