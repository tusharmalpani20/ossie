import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createDemoHighlight, createId, decodeDraft } from '@ossie/shared';
import { validateDemoPublicationDraft } from './demo-publication-response';

function fixture() {
 const doc=new Y.Doc();
 try {
  Y.applyUpdate(doc,buildCaptureDraft('demo','Explained','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
  const before=decodeDraft(Y.encodeStateAsUpdate(doc));
  if(before.kind!=='demo')throw Error('Demo required');
  const screen=before.chapters[0]!.screens[0]!;
  createDemoHighlight(doc,createId(),{title:'🐙'.repeat(1000),tooltip:'🐙'.repeat(4000),rect:{x:.1,y:.2,width:.3,height:.4},style:'outline',intensity:'medium',color:'highlight'},{screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null},{});
  const draft=decodeDraft(Y.encodeStateAsUpdate(doc));
  if(draft.kind!=='demo')throw Error('Demo required');
  return draft;
 }finally{doc.destroy();}
}
test('canonical current, historical and publication reader accepts strict Highlight Unicode payload unchanged',()=>{
 const draft=fixture(),before=JSON.stringify(draft);
 expect(()=>validateDemoPublicationDraft(draft)).not.toThrow();
 expect(JSON.stringify(draft)).toBe(before);
});
test('reader rejects widened action fields, invalid labels/styles/geometry and native-only metadata',()=>{
 const original=fixture();
 for(const patch of [{destination:{type:'finish'}},{trigger:'click'},{screenId:createId()},{deleted:false},{enabled:false},{title:' '},{title:'🐙'.repeat(1001)},{tooltip:'🐙'.repeat(4001)},{tooltip:'\ud800'},{style:'primary'},{intensity:'maximum'},{color:'#fff'},{rect:{x:.9,y:.2,width:.3,height:.4}}]){
  const draft=structuredClone(original),screen=draft.chapters[0]!.screens[0]!;
  Object.assign(screen.overlays[1]!,patch);
  expect(()=>validateDemoPublicationDraft(draft)).toThrow();
 }
});
