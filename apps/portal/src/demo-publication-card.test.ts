import {expect,test} from 'bun:test';
import {buildCaptureDraft,createId,DRAFT_BODY_MAX_CHARACTERS,DRAFT_MAX_ACTIONS} from '@ossie/shared';
import {validateDemoPublicationDraft} from './demo-publication-response';

function card(cardKind='welcome') {
 return {id:createId(),title:' Ready to explore 🐙 ',cardKind,
  body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:' Website redesign ',marks:[{type:'bold'}]}]}]},
  overlays:[{id:createId(),type:'cta',title:' Continue ',accessibleText:' Continue the Demo ',rect:{x:0,y:0,width:1,height:1},trigger:'click',enabled:true,destination:{type:cardKind==='finish'?'finish':'next'},style:'primary'}]};
}
function fixture(){return {schemaVersion:1,kind:'demo',title:'Authored cards',summary:'',cover:null,chapters:[{id:createId(),title:'Create workspace',screens:[card()]}]};}
test('reader confirms mixed and media-free cards with exact literal rich body and legacy Screenshot bytes',()=>{
 const draft=fixture(),legacy=buildCaptureDraft('demo','Captured','',[{assetId:createId(),width:800,height:600,instruction:'Open workspace',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]).canonical;
 if(legacy.kind!=='demo')throw Error();
 const screenshot=legacy.chapters[0]!.screens[0]!,bytes=JSON.stringify(screenshot);
 const mixed={...draft,chapters:[{...draft.chapters[0]!,screens:[draft.chapters[0]!.screens[0]!,screenshot,card('finish')]}]},before=JSON.stringify(mixed);
 expect(()=>validateDemoPublicationDraft(mixed)).not.toThrow();expect(JSON.stringify(mixed)).toBe(before);expect(JSON.stringify(screenshot)).toBe(bytes);
 expect(()=>validateDemoPublicationDraft(draft)).not.toThrow();
});
test('reader rejects hybrid cards, missing sole CTA and non-fixed or non-Finish actions',()=>{
 for(const patch of [{assetId:createId()},{altText:'Image'},{width:800},{height:600},{fit:'contain'},{crop:{x:0,y:0,width:1,height:1}},{cardKind:'intro'},{overlays:[]},{overlays:[card().overlays[0],card().overlays[0]]},{title:' '},{title:'\ud800'},{title:'a'.repeat(1001)},{body:{type:'doc',content:[]}}]){
  const draft=fixture();Object.assign(draft.chapters[0]!.screens[0]!,patch);expect(()=>validateDemoPublicationDraft(draft)).toThrow();
 }
 for(const patch of [{type:'guide'},{rect:{x:.1,y:0,width:.9,height:1}},{title:' '},{accessibleText:' '},{accessibleText:'\ud800'},{trigger:'hover'},{enabled:false},{style:'custom'},{destination:{type:'url',url:'javascript:alert(1)'}},{screenId:createId()}]){
  const draft=fixture();Object.assign(draft.chapters[0]!.screens[0]!.overlays[0]!,patch);expect(()=>validateDemoPublicationDraft(draft)).toThrow();
 }
 const finish=fixture();finish.chapters[0]!.screens[0]!.cardKind='finish';expect(()=>validateDemoPublicationDraft(finish)).toThrow();
 const undiscriminated=fixture();Reflect.deleteProperty(undiscriminated.chapters[0]!.screens[0]!,'cardKind');expect(()=>validateDemoPublicationDraft(undiscriminated)).toThrow();
 const missingImage=buildCaptureDraft('demo','Captured','',[{assetId:createId(),width:800,height:600,instruction:'Open workspace',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]).canonical;
 if(missingImage.kind!=='demo')throw Error();Reflect.deleteProperty(missingImage.chapters[0]!.screens[0]!,'assetId');expect(()=>validateDemoPublicationDraft(missingImage)).toThrow();
});
test('reader retains shared identity and total Screen limits for cards',()=>{
 const duplicate=fixture();duplicate.chapters[0]!.screens[0]!.overlays[0]!.id=duplicate.chapters[0]!.screens[0]!.id;expect(()=>validateDemoPublicationDraft(duplicate)).toThrow();
 const draft=fixture();draft.chapters[0]!.screens=Array.from({length:DRAFT_MAX_ACTIONS},()=>card());expect(()=>validateDemoPublicationDraft(draft)).not.toThrow();
 draft.chapters[0]!.screens.push(card());expect(()=>validateDemoPublicationDraft(draft)).toThrow();
});
test('reader validates card rich body grammar, unsafe URLs and aggregate character budget',()=>{
 const draft=fixture(),body=draft.chapters[0]!.screens[0]!.body;
 body.content[0]!.content[0]!.text='a'.repeat(DRAFT_BODY_MAX_CHARACTERS);expect(()=>validateDemoPublicationDraft(draft)).not.toThrow();
 body.content[0]!.content.push({type:'text',text:'b',marks:[]});expect(()=>validateDemoPublicationDraft(draft)).toThrow();
 const unsafe=fixture();Object.assign(unsafe.chapters[0]!.screens[0]!.body.content[0]!.content[0]!,{marks:[{type:'link',attrs:{href:'javascript:alert(1)',target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}}]});expect(()=>validateDemoPublicationDraft(unsafe)).toThrow();
});
