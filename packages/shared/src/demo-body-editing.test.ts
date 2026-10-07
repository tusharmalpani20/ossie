import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,createId,createDemoCardScreen,getDemoBody,removeDemoScreen,restoreDemoScreen} from './index';
function fixture(){
 const doc=new Y.Doc({gc:false}),initial=buildBlankDraft('demo','Demo','');Y.applyUpdate(doc,initial.state);
 if(initial.canonical.kind!=='demo')throw Error('Expected Demo');
 const id=createId(),actionId=createId(),placement={chapterId:initial.canonical.chapters[0]!.id,previousScreenId:null,nextScreenId:null};
 createDemoCardScreen(doc,id,actionId,{cardKind:'finish',title:'Finish',body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Done',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}},placement,{});
 const root=doc.getMap('draft'),screens=root.get('screens') as Y.Map<Y.Map<unknown>>,screen=screens.get(id)!;
 return {doc,id,actionId,placement,root,screen};
}
test('Demo body binding borrows a visible managed card fragment and refuses hidden/foreign owners',()=>{
 const f=fixture();try{
 const body=f.screen.get('body');if(!(body instanceof Y.XmlFragment))throw Error('Expected native body');expect(getDemoBody(f.doc,f.id)).toBe(body);
 for(const id of [f.actionId,f.placement.chapterId,createId()])expect(()=>getDemoBody(f.doc,id)).toThrow();
 removeDemoScreen(f.doc,f.id,f.placement,{});expect(()=>getDemoBody(f.doc,f.id)).toThrow();
 restoreDemoScreen(f.doc,f.id,f.placement,{});expect(getDemoBody(f.doc,f.id)).toBe(body);
 const chapter=(f.root.get('chapters') as Y.Map<Y.Map<unknown>>).get(f.placement.chapterId)!;
 chapter.set('deleted',true);expect(()=>getDemoBody(f.doc,f.id)).toThrow();chapter.set('deleted',false);
 (f.root.get('chapterOrder') as Y.Array<string>).delete(0,1);expect(()=>getDemoBody(f.doc,f.id)).toThrow();
 }finally{f.doc.destroy();}
});
test('corrective card body Undo can borrow the same fragment while prose or labels are incomplete',()=>{
 const f=fixture();try{
 const body=getDemoBody(f.doc,f.id),title=f.screen.get('title') as Y.Text;
 title.delete(0,title.length);(body.get(0) as Y.XmlElement).setAttribute('unsupported','invalid');
 expect(getDemoBody(f.doc,f.id)).toBe(body);
 f.screen.set('body',new Y.XmlElement('paragraph'));expect(()=>getDemoBody(f.doc,f.id)).toThrow();
 }finally{f.doc.destroy();}
});
