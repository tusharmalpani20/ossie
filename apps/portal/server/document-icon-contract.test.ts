import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,historyOperationInfo,type DocumentDraft} from '@ossie/shared';
import {collaborationScratch} from './collaboration-store';
import {collaborationChanges,supportedCollaborationChange} from './collaboration-differences';
import {assertRawDraftRecords} from './collaboration-records';
test('strict icon change admits native editing and records a value-free history summary',()=>{
 const doc=new Y.Doc();try{const initial=buildBlankDraft('document','Guide','');Y.applyUpdate(doc,initial.state);const before=collaborationScratch(initial.state);
 doc.getMap('draft').set('icon','👩🏽‍💻');const after=collaborationScratch(Y.encodeStateAsUpdate(doc));expect(supportedCollaborationChange(before.draft,after.draft)).toBe(true);expect(()=>assertRawDraftRecords(before,after)).not.toThrow();
 const changes=collaborationChanges(before.draft,after.draft);expect(changes).toHaveProperty('documentIcon',true);expect(historyOperationInfo('content.draft.edited',{changes}).summary).toBe('Document icon edited.');expect(JSON.stringify(changes)).not.toContain('👩🏽‍💻');
 const malformed={...after.draft,icon:'two 🐙 🐙'} as DocumentDraft;expect(supportedCollaborationChange(before.draft,malformed)).toBe(false);
 const structural=structuredClone(after.draft) as DocumentDraft;structural.sections[0]!.id='replaced';expect(supportedCollaborationChange(before.draft,structural)).toBe(false);
 }finally{doc.destroy();}
});
for(const mode of ['equal','away-back'] as const)test(`icon ${mode} ownership rewrite keeps canonical history quiet`,()=>{
 const doc=new Y.Doc();try{const initial=buildBlankDraft('document','Guide','');Y.applyUpdate(doc,initial.state);const before=collaborationScratch(initial.state),root=doc.getMap('draft');
 if(mode==='away-back')root.set('icon','🐙');root.set('icon',null);const after=collaborationScratch(Y.encodeStateAsUpdate(doc));
 expect(after.draft).toEqual(before.draft);expect(()=>assertRawDraftRecords(before,after)).not.toThrow();expect(collaborationChanges(before.draft,after.draft)).not.toHaveProperty('documentIcon');
 }finally{doc.destroy();}
});
test('malformed native icon is rejected during scratch materialization',()=>{
 const doc=new Y.Doc();try{Y.applyUpdate(doc,buildBlankDraft('document','Guide','').state);doc.getMap('draft').set('icon',' ❤️');expect(()=>collaborationScratch(Y.encodeStateAsUpdate(doc))).toThrow();}finally{doc.destroy();}
});
