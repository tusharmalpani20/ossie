import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft } from './index';
test('schema accepts frozen primitive GIF and retains its hidden payload', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
    const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, section = [...(root.get('sections') as Y.Map<Y.Map<unknown>>).values()][0]!, order = section.get('blockOrder') as Y.Array<string>, id = createId();
    blocks.set(id, new Y.Map<unknown>([['id',id],['type','gif'],['assetId',createId()],['altText','Animated instruction'],['deleted',false]]));
    order.push([id]);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
    order.delete(0,1); blocks.get(id)!.set('deleted',true);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
  } finally { doc.destroy(); }
});
import { canonicalInitialDocumentGif, canonicalDocumentGifProposal, createDocumentGif, removeDocumentGif, restoreDocumentGif, documentGifRecords, getDocumentBody, getDraftLabel, createDocumentText, type DocumentBlockPlacement } from './index';
function blank() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document','Guide','').state);
  const placement:DocumentBlockPlacement={sectionId:[...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!,previousBlockId:null,nextBlockId:null};
  return {doc,placement};
}
test('ordinary GIF deletion binds the existing ID and fresh revision without client payload', () => {
  const { doc, placement } = blank();
  try {
    const proposal = { contentId: createId(), generation: 1, action: 'delete' as const, gifId: createId(), gif: null, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDocumentGifProposal(proposal))).toEqual(proposal);
    for (const bad of [{ ...proposal, gifId: null }, { ...proposal, gif: { assetId: createId(), altText: 'replacement' } }, { ...proposal, expectedRevision: null }, { ...proposal, sourceOperationId: crypto.randomUUID() }, { ...proposal, expectedOperationId: crypto.randomUUID() }])
      expect(() => canonicalDocumentGifProposal(bad as never)).toThrow();
  } finally { doc.destroy(); }
});
test('GIF lifecycle preserves exact primitive payload/map and strict proposal orientation',()=>{
  const {doc,placement}=blank(),id=createId(),gif={assetId:createId(),altText:'  Animation description  '};
  try {
    const result=createDocumentGif(doc,id,gif,placement,{}), map=(doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id);
    expect(canonicalInitialDocumentGif(id,gif)).toBe(JSON.stringify({id,type:'gif',...gif}));
    expect(()=>getDocumentBody(doc,id)).toThrow(); expect(()=>getDraftLabel(doc,{type:'step',id,field:'altText'})).toThrow();
    removeDocumentGif(doc,id,placement,{}); expect(documentGifRecords(doc)[0]).toEqual({id,managed:true,deleted:true,gif:result.gif});
    restoreDocumentGif(doc,id,placement,{}); expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(map);
    const before=Y.encodeStateAsUpdate(doc); expect(()=>createDocumentGif(doc,createId(),gif,placement,{})).toThrow(); expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    const proposal={contentId:createId(),generation:1,action:'create' as const,gifId:null,gif,placement,expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
    expect(Object.keys(JSON.parse(canonicalDocumentGifProposal(proposal)))).toEqual(['contentId','generation','action','gifId','gif','placement','expectedRevision','sourceOperationId','expectedOperationId']);
    expect(()=>canonicalDocumentGifProposal({...proposal,title:'invented'} as never)).toThrow();
    expect(()=>canonicalDocumentGifProposal({...proposal,action:'remove',gifId:id,expectedRevision:null} as never)).toThrow();
  } finally {doc.destroy();}
});
test.each([{altText:''},{altText:' '},{altText:'x\0'},{altText:'\ud800'},{altText:'x'.repeat(1001)},{altText:'x',decorative:false},{altText:'x',body:{}},{altText:'x',assetId:null}])('GIF rejects invalid reviewed payload %j',bad=>{
  expect(()=>canonicalInitialDocumentGif(createId(),{assetId:createId(),...bad} as never)).toThrow();
});
test('Decorative GIF permits blank alt while keeping strict hidden payload and global identities',()=>{
  const {doc,placement}=blank(),id=createId(),assetId=createId();
  try {
    createDocumentGif(doc,id,{assetId,altText:'',decorative:true},placement,{});
    removeDocumentGif(doc,id,placement,{});
    const block=(doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
    expect(documentGifRecords(doc)[0]!.gif).toEqual({id,type:'gif',assetId,altText:'',decorative:true});
    for(const [field,value] of [['altText',new Y.Text('wrong')],['body',{}],['decorative',false]] as const){
      const prior=block.get(field); block.set(field,value); expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
      if(prior===undefined)block.delete(field);else block.set(field,prior);
    }
    (doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(placement.sectionId)!.set('blockOrder',new Y.Array<string>());
    const order=(doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(placement.sectionId)!.get('blockOrder') as Y.Array<string>;
    order.push([id]);expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow(); order.delete(0,1);
    const blocks=doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    blocks.set(placement.sectionId,new Y.Map<unknown>([['id',placement.sectionId],['type','gif'],['assetId',assetId],['altText','GIF'],['deleted',true]]));
    expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
  } finally {doc.destroy();}
});
test('hidden GIF bytes count with no other hidden kind and aggregate record cap',()=>{
  const {doc,placement}=blank();
  try {
    for(let i=0;i<11;i++){
      const id=createId();createDocumentText(doc,id,placement,{}); const paragraph=getDocumentBody(doc,id).get(0) as Y.XmlElement, text=new Y.XmlText();text.insert(0,'x'.repeat(90000));paragraph.insert(0,[text]);placement.nextBlockId=id;
    }
    expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
    const blocks=doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    for(let i=0;i<189;i++){const id=createId();blocks.set(id,new Y.Map<unknown>([['id',id],['type','gif'],['assetId',createId()],['altText','z'.repeat(1000)],['deleted',true]]));}
    expect(blocks.size).toBe(200);expect(Y.encodeStateAsUpdate(doc).byteLength).toBeLessThan(2*1024*1024);expect(()=>decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
  } finally {doc.destroy();}
  const other=blank();try {const blocks=other.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;for(let i=0;i<200;i++){const id=createId();blocks.set(id,new Y.Map<unknown>([['id',id],['type','gif'],['assetId',createId()],['altText','GIF'],['deleted',true]]));}expect(documentGifRecords(other.doc)).toHaveLength(200);expect(()=>createDocumentGif(other.doc,createId(),{assetId:createId(),altText:'GIF'},other.placement,{})).toThrow();}finally{other.doc.destroy();}
});
