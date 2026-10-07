import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,createDemoCardScreen,createId,decodeDraft} from '@ossie/shared';
import {supportedCollaborationChange,collaborationChanges} from './collaboration-differences';
test('safe card prose passes the full projection gate and contributes a body Audit count without private text',()=>{
 const initial=buildBlankDraft('demo','Demo',''),doc=new Y.Doc();try{
 Y.applyUpdate(doc,initial.state);if(initial.canonical.kind!=='demo')throw Error('Expected Demo');
 const id=createId();createDemoCardScreen(doc,id,createId(),{cardKind:'finish',title:'Finish',body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Done',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}},{chapterId:initial.canonical.chapters[0]!.id,previousScreenId:null,nextScreenId:null},{});
 const before=decodeDraft(Y.encodeStateAsUpdate(doc)),body=((doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.get('body') as Y.XmlFragment),text=new Y.XmlText();text.insert(0,'Private author prose',{bold:{}});(body.get(0) as Y.XmlElement).insert(0,[text]);
 const after=decodeDraft(Y.encodeStateAsUpdate(doc));expect(supportedCollaborationChange(before,after)).toBe(true);
 const changes=collaborationChanges(before,after);expect(changes.bodies).toBe(1);expect(changes.screenLabels).toBe(0);expect(changes.guideLabels).toBe(0);expect(JSON.stringify(changes)).not.toContain('Private author prose');
 const changedKind=structuredClone(after);if(changedKind.kind!=='demo')throw Error('Expected Demo');const card=changedKind.chapters[0]!.screens[0]!;if(!('cardKind' in card))throw Error('Expected card');card.cardKind='welcome';
 expect(supportedCollaborationChange(after,changedKind)).toBe(false);
 expect(supportedCollaborationChange(after,after)).toBe(true);expect(collaborationChanges(after,after).bodies).toBe(0);
 }finally{doc.destroy();}
});
