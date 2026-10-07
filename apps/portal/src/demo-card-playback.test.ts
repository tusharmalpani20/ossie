import {expect,test} from 'bun:test';
import {createId,initialDemoCard,type DemoDraft} from '@ossie/shared';
import {beginDemoPlayback,transitionDemoPlayback} from './demo-playback';
import {demoHistoryChanges} from './demo-history-diff';

function fixture():DemoDraft {
 const body={type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:'Your workspace is ready.'}]}]};
 return {schemaVersion:1,kind:'demo',title:'Workspace',summary:'',cover:null,chapters:[{id:createId(),title:'Create',screens:[
  initialDemoCard(createId(),createId(),{cardKind:'welcome',title:'Start exploring',body,action:{title:'Start',accessibleText:'Start the Demo',style:'primary',destination:{type:'next'}}}),
  initialDemoCard(createId(),createId(),{cardKind:'finish',title:'Workspace ready',body,action:{title:'Finish',accessibleText:'Finish the Demo',style:'primary',destination:{type:'finish'}}}),
 ]}]};
}
test('Welcome starts only in the first position and Finish completes only on its owned action',()=>{
 const draft=fixture(),screens=draft.chapters[0]!.screens;
 const start=beginDemoPlayback(draft).state;
 expect(start).toMatchObject({screenId:screens[0]!.id,complete:false});
 const finish=transitionDemoPlayback(draft,start,{type:'guide',guideId:screens[0]!.overlays[0]!.id}).state;
 expect(finish).toMatchObject({screenId:screens[1]!.id,complete:false});
 expect(transitionDemoPlayback(draft,finish,{type:'guide',guideId:screens[0]!.overlays[0]!.id}).state.complete).toBe(false);
 expect(transitionDemoPlayback(draft,finish,{type:'guide',guideId:screens[1]!.overlays[0]!.id}).state.complete).toBe(true);
 draft.chapters[0]!.screens.reverse();
 expect(beginDemoPlayback(draft).state).toMatchObject({screenId:screens[0]!.id,complete:false});
});
test('card history keeps safe rich bodies and names kind without invented image values',()=>{
 const before=fixture(),after=structuredClone(before),card=after.chapters[0]!.screens[0]!;
 if(!('cardKind' in card))throw Error('Expected card fixture');
 card.body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Reviewed setup',marks:[{type:'bold'}]}]}]};
 const changes=demoHistoryChanges(before,after),body=changes.find(change=>change.label.endsWith(' · card body'));
 expect(body?.richBody?.after).toEqual(card.body);
 card.body.content=[];
 expect(body?.richBody?.after?.content).toHaveLength(1);
 const added=demoHistoryChanges(null,before);
 expect(added.some(change=>change.label.endsWith(' · card kind')&&change.after==='Welcome card')).toBe(true);
 expect(added.some(change=>/alt text|recorded screenshot|source dimensions|image fit/.test(change.label))).toBe(false);
});
