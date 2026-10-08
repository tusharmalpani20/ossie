import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, editDraftLabel, getDocumentBody } from '@ossie/shared';
import { StepScreenshotCaptureIdentities } from './step-screenshot-capture-identity';
function fixture() {
  const initial = buildCaptureDraft('document', 'Document', '', [0, 1].map(index => ({ assetId:createId(), width:40,height:30,
    instruction:`Step ${index}`,altText:'Original description',click:{x:.2,y:.3},sourceUrl:'https://example.test' })));
  if(initial.canonical.kind!=='document') throw Error('Document fixture');
  const ids=initial.canonical.sections[0]!.blocks.map(block=>block.id), doc=new Y.Doc();
  Y.applyUpdate(doc,initial.state);
  const blocks=doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
  for(const id of ids) blocks.get(id)!.set('assetId',null);
  return {doc,ids,blocks,observer:new StepScreenshotCaptureIdentities(doc)};
}
test('native nested screenshot away/back retires original token but unrelated title/body/Step edits do not',()=>{
  const {doc,ids,blocks,observer}=fixture();
  try {
    const id=ids[0]!, original=observer.get(id)!;
    editDraftLabel(doc,{type:'step',id,field:'title'},'Different title',{});
    const body=getDocumentBody(doc,id), paragraph=body.get(0) as Y.XmlElement, text=new Y.XmlText();text.insert(0,'Native prose');paragraph.insert(0,[text]);
    editDraftLabel(doc,{type:'step',id:ids[1]!,field:'altText'},'Other Step description',{});
    expect(observer.get(id)).toBe(original);
    editDraftLabel(doc,{type:'step',id,field:'altText'},'Away',{});
    editDraftLabel(doc,{type:'step',id,field:'altText'},'Original description',{});
    expect(observer.get(id)).not.toBe(original); expect(observer.get(id)!.sequence).toBeGreaterThan(original.sequence);
    const before=observer.get(id)!; blocks.get(id)!.set('assetId',createId());expect(observer.get(id)).toBeNull();
    blocks.get(id)!.set('assetId',null);expect(observer.get(id)).not.toBe(before);
  } finally {observer.dispose();doc.destroy();}
});
test('map replacement, disappearance and room retirement cannot revive an equal native target',()=>{
  const {doc,ids,blocks,observer}=fixture();
  try {
    const id=ids[0]!, original=observer.get(id)!;
    blocks.get(id)!.set('deleted',true);expect(observer.get(id)).toBeNull();
    blocks.get(id)!.delete('deleted');expect(observer.get(id)).not.toBe(original);
    const current=observer.get(id)!; const old=blocks.get(id)!;
    const replacement=new Y.Map<unknown>();
    for(const [key,value] of old) replacement.set(key,value instanceof Y.Map || value instanceof Y.Array || value instanceof Y.Text || value instanceof Y.XmlFragment ? value.clone() : value);
    blocks.set(id,replacement);expect(observer.get(id)?.step).toBe(replacement);expect(observer.get(id)).not.toBe(current);
    observer.dispose();expect(observer.get(id)).toBeNull();
  } finally {observer.dispose();doc.destroy();}
});
