import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId,decodeDraft,setDemoScreenCrop,type DemoDraft} from '@ossie/shared';
import {changedDemoScreens} from './collaboration-demo-screen-causality';

test('equal-value edits to a crop-hidden Guide fence parent Undo without changing its retained payload',()=>{
  const doc=new Y.Doc({gc:false});
  try{
    Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Source',sourceUrl:null,click:{x:.9,y:.9}}]).state);
    const draft=decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,screen=draft.chapters[0]!.screens[0]!;
    if('cardKind' in screen)throw Error('Screenshot');
    const guide=screen.overlays[0]!;
    setDemoScreenCrop(doc,screen.id,screen,{x:0,y:0,width:.5,height:.5},{},[guide.id]);
    const previous=Y.encodeStateAsUpdate(doc),map=(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guide.id)!,body=map.get('body') as Y.Text;
    body.insert(0,'Peer');body.delete(0,4);
    const current=Y.encodeStateAsUpdate(doc);
    expect(decodeDraft(current)).toEqual(decodeDraft(previous));
    expect(changedDemoScreens({state:previous},{state:current})).toEqual([screen.id]);
  }finally{doc.destroy();}
});
