import { expect, test } from 'bun:test';
import { buildBlankDraft, createId, type DemoDraft, type DocumentDraft } from '@ossie/shared';
import { validatePublicDocumentPayload, PublicDocumentReaderController } from './public-document-reader';
import { validatePublicLinkPayload, PublicLinkReaderController } from './public-link-reader';
import { validateDemoPublicationDraft } from './demo-publication-response';
const cover={assetId:createId(),altText:'चरण का आवरण'};
function documentPayload() {
    const draft=buildBlankDraft('document','प्रक्रिया','').canonical as DocumentDraft;
    draft.locale='hi-IN';draft.tags=['हिन्दी','Literal <tag>'];draft.cover={...cover};
    draft.sections[0]!.blocks=[{id:createId(),type:'header',title:'Start here'}];
    return {draft,publicationTheme:'ossie-pop' as const,publicationFontPair:'ossie-pop' as const};
}
function demoPayload() {
    const draft:DemoDraft={schemaVersion:1,kind:'demo',title:'Walkthrough',summary:'',cover:{...cover},chapters:[{
        id:createId(),title:'Start',screens:[{id:createId(),title:'Page',assetId:createId(),altText:'Page screenshot',width:800,height:600,fit:'contain',overlays:[{
            id:createId(),type:'guide',title:'Finish',body:'',accessibleText:'Finish',point:{x:.5,y:.5},trigger:'click',enabled:true,destination:{type:'finish'},
        }]}],
    }]};
    return {kind:'demo' as const,draft,publicationTheme:'ossie-pop' as const,publicationFontPair:'ossie-pop' as const};
}
test('Document public and selected-copy responses retain strict literal language, tags and independent cover payloads',()=>{
    const value=documentPayload(),result=validatePublicDocumentPayload(value);
    expect(result).toEqual(value);expect(result.draft).not.toBe(value.draft);
    expect(result.draft.tags).not.toBe(value.draft.tags);expect(result.draft.cover).not.toBe(value.draft.cover);
    value.draft.tags.push('later');value.draft.cover!.altText='later';
    expect(result.draft.tags).toEqual(['हिन्दी','Literal <tag>']);expect(result.draft.cover!.altText).toBe(cover.altText);
    const authored=documentPayload();authored.draft.icon='🐙';
    expect(validatePublicDocumentPayload(authored).draft.icon).toBe('🐙');
    const linked=validatePublicLinkPayload({kind:'document',...authored});
    if(linked.draft.kind!=='document')throw Error('Expected Document payload');
    expect(linked.draft.icon).toBe('🐙');
    const decorative=documentPayload();decorative.draft.cover={assetId:cover.assetId,altText:'',decorative:true};
    expect(validatePublicLinkPayload({kind:'document',...decorative}).draft.cover).toEqual(decorative.draft.cover);
});
test('Demo selected-copy guard and neutral public response admit strict cover while retaining all saved content unchanged',()=>{
    const value=demoPayload(),before=JSON.stringify(value);
    expect(()=>validateDemoPublicationDraft(value.draft)).not.toThrow();expect(JSON.stringify(value)).toBe(before);
    const result=validatePublicLinkPayload(value);expect(result).toEqual(value);expect(result.draft.cover).not.toBe(value.draft.cover);
    value.draft.cover!.altText='later';expect(result.draft.cover!.altText).toBe(cover.altText);
    const decorative=demoPayload();decorative.draft.cover={assetId:cover.assetId,altText:'',decorative:true};
    expect(validatePublicLinkPayload(decorative).draft.cover).toEqual(decorative.draft.cover);
});
test('Document response rejects invalid and widened metadata without relaxing block identity or strict emoji icon guards',()=>{
    for(const patch of [{locale:'HI-in'},{locale:'en_US'},{tags:['same','same']},{tags:[' padded ']},{tags:Array(21).fill('tag')},{tags:['\ud800']},{icon:'not an emoji'},{icon:' 🐙'},{icon:'🐙🐙'},{locale:'hi-IN',privateMetadata:true}]){
        const value=documentPayload();Object.assign(value.draft,patch);expect(()=>validatePublicDocumentPayload(value)).toThrow();
    }
    const duplicate=documentPayload();duplicate.draft.sections[0]!.blocks.push(structuredClone(duplicate.draft.sections[0]!.blocks[0]!));
    expect(()=>validatePublicDocumentPayload(duplicate)).toThrow();
});
test('both public response kinds reject invalid or widened cover fields before returning a copy',()=>{
    for(const bad of [{assetId:'bad',altText:'Cover'},{assetId:cover.assetId,altText:' '},{...cover,decorative:false},{...cover,altText:'\ud800'},{...cover,privateUrl:'https://private.invalid'},Object.assign(Object.create({privateField:true}),cover)]){
        const document=documentPayload();document.draft.cover=bad as typeof cover;
        const demo=demoPayload();demo.draft.cover=bad as typeof cover;
        expect(()=>validatePublicDocumentPayload(document)).toThrow();expect(()=>validatePublicLinkPayload(demo)).toThrow();
    }
});
test('metadata acceptance does not allow a mounted immutable Document response to change language, tags, icon or cover',async()=>{
    for(const field of ['locale','tags','icon','cover'] as const){
        const original=documentPayload(),changed=structuredClone(original);changed.draft[field]=({locale:'fr',tags:['different'],icon:'🐙',cover:{...cover,altText:'Different'}}[field]) as never;
        let calls=0;const controller=new PublicDocumentReaderController('/public',()=>{},(async()=>new Response(JSON.stringify(++calls===1?original:changed),{headers:{'Content-Type':'application/json'}})) as unknown as typeof fetch);
        await controller.refresh();const saved=controller.view.payload!.draft;await controller.refresh();
        expect(controller.view.payload!.draft).toBe(saved);expect(controller.view.error).toBeTruthy();controller.dispose();
    }
});

test('cover acceptance does not allow a mounted Demo route to change its immutable asset reference',async()=>{
    const original=demoPayload(),changed=structuredClone(original);changed.draft.cover!.assetId=createId();
    let calls=0;const controller=new PublicLinkReaderController('/public',()=>{},async()=>new Response(JSON.stringify(++calls===1?original:changed),{headers:{'Content-Type':'application/json'}}));
    await controller.refresh();const saved=controller.view.payload!.draft;await controller.refresh();
    expect(controller.view.payload!.draft).toBe(saved);expect(controller.view.verified).toBe(false);expect(controller.view.error).toBeTruthy();controller.dispose();
});
