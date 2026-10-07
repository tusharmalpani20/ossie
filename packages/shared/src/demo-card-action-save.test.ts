import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,createId,createDemoCardScreen,createDemoScreen,decodeDraft,getDraftCtaSave,editDraftCtaSave,type DemoCardKind,type DemoCtaSave} from './index';
function fixture(cardKind:DemoCardKind){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);const root=doc.getMap('draft'),chapterId=[...(root.get('chapters') as Y.Map<unknown>).keys()][0]!,screenId=createId(),actionId=createId(),targetId=createId();
 createDemoCardScreen(doc,screenId,actionId,{cardKind,title:'Card title',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Card body'}]}]},action:{title:'Action text',accessibleText:'Action name',style:'primary',destination:{type:'finish'}}},{chapterId,previousScreenId:null,nextScreenId:null},{});
 createDemoScreen(doc,targetId,{assetId:createId(),title:'Screenshot',altText:'Workspace'},640,480,{chapterId,previousScreenId:screenId,nextScreenId:null},{});
 const screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,action=(root.get('overlays') as Y.Map<Y.Map<unknown>>).get(actionId)!;
 return {doc,screen,action,actionId,targetId};
}
test('Welcome action Save and inverse bundles retain peer prose and every native card container',()=>{
 const f=fixture('welcome'),peer=new Y.Doc({gc:false});try{
 const before=getDraftCtaSave(f.doc,f.actionId),after:DemoCtaSave={...before,style:'neutral',destination:{type:'screen',screenId:f.targetId}},containers=[f.screen,f.screen.get('body'),f.screen.get('title'),f.screen.get('overlayOrder'),f.action,f.action.get('rect'),f.action.get('destination'),f.action.get('title'),f.action.get('accessibleText')],rectItems=[...(f.action.get('rect') as Y.Map<unknown>)._map].map(([key,item])=>[key,item.id]);
 const actor={},updates:unknown[]=[];f.doc.on('update',(_update,origin)=>updates.push(origin));expect(editDraftCtaSave(f.doc,f.actionId,after,actor)).toBe(true);expect(updates).toEqual([actor]);
 Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));const peerRoot=peer.getMap('draft'),screen=(peerRoot.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.get('id') as string)!,action=(peerRoot.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.actionId)!,body=screen.get('body') as Y.XmlFragment;
 ((body.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0,'Peer ');(screen.get('title') as Y.Text).insert(0,'Peer ');(action.get('title') as Y.Text).insert(0,'Peer ');(action.get('accessibleText') as Y.Text).insert(0,'Peer ');Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
 // The existing semantic Undo/Redo path applies the immutable source bundles.
 expect(editDraftCtaSave(f.doc,f.actionId,before,actor)).toBe(true);expect(getDraftCtaSave(f.doc,f.actionId)).toEqual(before);expect(editDraftCtaSave(f.doc,f.actionId,after,actor)).toBe(true);expect(getDraftCtaSave(f.doc,f.actionId)).toEqual(after);
 expect([f.screen,f.screen.get('body'),f.screen.get('title'),f.screen.get('overlayOrder'),f.action,f.action.get('rect'),f.action.get('destination'),f.action.get('title'),f.action.get('accessibleText')]).toEqual(containers);expect([...(f.action.get('rect') as Y.Map<unknown>)._map].map(([key,item])=>[key,item.id])).toEqual(rectItems);
 const draft=decodeDraft(Y.encodeStateAsUpdate(f.doc));if(draft.kind!=='demo')throw Error('Expected Demo');expect(draft.chapters[0]!.screens[0]).toMatchObject({title:'Peer Card title',body:{content:[{content:[{text:'Peer Card body'}]}]},overlays:[{title:'Peer Action text',accessibleText:'Peer Action name'}]});
 expect(editDraftCtaSave(f.doc,f.actionId,after,actor)).toBe(false);
 }finally{peer.destroy();f.doc.destroy();}
});
test('Finish accepts style-only settings and refuses altered geometry or destination without mutation',()=>{
 const f=fixture('finish');try{
 const before=getDraftCtaSave(f.doc,f.actionId);expect(editDraftCtaSave(f.doc,f.actionId,{...before,style:'neutral'},{})).toBe(true);const current=getDraftCtaSave(f.doc,f.actionId),bytes=Y.encodeStateAsUpdate(f.doc);let updates=0;f.doc.on('update',()=>updates++);
 const invalid:DemoCtaSave[]=[{...current,rect:{x:0,y:0,width:.9,height:1}},{...current,destination:{type:'next'}},{...current,destination:{type:'screen',screenId:f.targetId}},{...current,destination:{type:'url',url:'https://example.test/'}}];
 for(const value of invalid){expect(()=>editDraftCtaSave(f.doc,f.actionId,value,{})).toThrow();expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);}
 expect(updates).toBe(0);expect(getDraftCtaSave(f.doc,f.actionId)).toEqual(current);
 }finally{f.doc.destroy();}
});
