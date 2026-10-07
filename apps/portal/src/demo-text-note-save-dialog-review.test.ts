import { requireScreenshot } from "./test-demo-screenshot";
import {expect,test} from 'bun:test';
import {buildCaptureDraft,createId,decodeDraft,type DemoTextNote} from '@ossie/shared';
import {copyTextNoteSaveReview} from './demo-text-note-save-dialog-review';
function fixture(){
 const draft=decodeDraft(buildCaptureDraft('demo','Website redesign','Review together',[{assetId:createId(),width:1200,height:750,instruction:'Choose workspace',altText:'Project overview',sourceUrl:null,click:{x:.5,y:.5}}]).state);if(draft.kind!=='demo')throw Error();
 const screen=requireScreenshot(draft.chapters[0]!.screens[0]!),note:DemoTextNote={id:createId(),type:'text',title:'  Website review 🐙  ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'<script>literal text</script>',marks:[{type:'bold'}]}]}]},rect:{x:.1,y:.2,width:.4,height:.3},enabled:true};screen.overlays.push(note);
 return{draft,screen,note,prepared:{draft:structuredClone(draft),note:structuredClone(note),before:{rect:{...note.rect}},revision:7}};
}
test('position review copies exact image, generation, revision, literal Name and rich context independently',()=>{
 const f=fixture(),review=copyTextNoteSaveReview(f.prepared,f.draft,f.note.id,f.screen.id,2);expect(review.before).toEqual({rect:{x:.1,y:.2,width:.4,height:.3}});expect(review.generation).toBe(2);expect(review.revision).toBe(7);
 expect(review.note.title).toBe('  Website review 🐙  ');expect(review.note.body).toEqual({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'<script>literal text</script>',marks:[{type:'bold'}]}]}]});
 expect(review.source).toEqual({chapterId:f.draft.chapters[0]!.id,screenId:f.screen.id,assetId:f.screen.assetId,width:1200,height:750,fit:'contain'});
 f.prepared.before.rect.x=.5;f.prepared.note.title='Caller mutation';f.prepared.note.body.content=[];requireScreenshot(f.prepared.draft.chapters[0]!.screens[0]!).assetId=createId();expect(review.before.rect.x).toBe(.1);expect(review.note.title).toBe('  Website review 🐙  ');expect(review.note.body.content).toHaveLength(1);expect(review.source.assetId).toBe(f.screen.assetId);
});
test.each(['owner','note','before','image','dimensions','crop','chapter','rich-mark','revision-zero','revision-overflow','generation-zero','generation-overflow'])('position review rejects %s mismatch before authorizing Save',kind=>{
 const f=fixture();let screenId=f.screen.id,generation=2;
 if(kind==='owner')screenId=createId();else if(kind==='note')f.prepared.note.id=createId();else if(kind==='before')f.prepared.before.rect.x=.2;
 else if(kind==='image')requireScreenshot(f.prepared.draft.chapters[0]!.screens[0]!).assetId=createId();else if(kind==='dimensions')requireScreenshot(f.prepared.draft.chapters[0]!.screens[0]!).width=750;
 else if(kind==='crop')requireScreenshot(f.prepared.draft.chapters[0]!.screens[0]!).crop={x:.1,y:.1,width:.8,height:.8};else if(kind==='chapter')f.prepared.draft.chapters[0]!.title='Peer Chapter';
 else if(kind==='rich-mark'){const p=f.prepared.note.body.content[0]!;if(p.type!=='paragraph')throw Error();const t=p.content[0]!;if(t.type!=='text')throw Error();t.marks=[{type:'italic'}];}
 else if(kind==='revision-zero')f.prepared.revision=0;else if(kind==='revision-overflow')f.prepared.revision=2147483647;else if(kind==='generation-zero')generation=0;else generation=1000000000;
 expect(()=>copyTextNoteSaveReview(f.prepared,f.draft,f.note.id,screenId,generation)).toThrow();
});
test('peer rich formatting requires explicit fresh review while matching revised context is accepted',()=>{
 const f=fixture(),peer=structuredClone(f.draft),note=requireScreenshot(peer.chapters[0]!.screens[0]!).overlays.at(-1)!;if(note.type!=='text')throw Error();const p=note.body.content[0]!;if(p.type!=='paragraph')throw Error();const t=p.content[0]!;if(t.type!=='text')throw Error();t.marks=[{type:'italic'}];
 expect(()=>copyTextNoteSaveReview(f.prepared,peer,f.note.id,f.screen.id,2)).toThrow();const fresh={draft:peer,note,before:{rect:{...note.rect}},revision:8};expect(copyTextNoteSaveReview(fresh,peer,f.note.id,f.screen.id,2).note.body).toEqual({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'<script>literal text</script>',marks:[{type:'italic'}]}]}]});
});
