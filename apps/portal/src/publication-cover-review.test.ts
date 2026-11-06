import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, documentPublicationReadiness, demoPublicationReadiness } from '@ossie/shared';
import { DocumentPublicationController } from './document-publication-controller';
import { DemoPublicationController } from './demo-publication-controller';
import { ApiError } from './api';

async function fixture(kind:'document'|'demo', reused=false, covered=true) {
    const contentId=createId(),projectId=createId(),actorId=createId(),imageId=createId();
    const draft=buildCaptureDraft(kind,'Publication','',[{assetId:imageId,width:800,height:600,instruction:'Finish',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).canonical;
    if(covered)draft.cover={assetId:reused?imageId:createId(),altText:'Cover image'};
    const source={generation:2,revision:7,draftDigest:[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(draft))))].map(x=>x.toString(16).padStart(2,'0')).join('')};
    const local=draft.kind==='document'?documentPublicationReadiness(draft):demoPublicationReadiness(draft);
    const coverIssue={code:'media-unavailable',location:{field:'cover'},assetId:draft.cover?.assetId};
    const review={content:{id:contentId,projectId,kind,title:draft.title,generation:2,revision:7},draft,source,
        readiness:{...local,ready:false,issues:[coverIssue] as unknown[]},canPublish:true,latestPublication:null,...(kind==='document'?{publications:[]}:{}),changedSincePublication:null};
    let response:unknown=review, readable=true, calls=0;
    const request=async<T>()=>{calls++;if(response instanceof Error)throw response;return structuredClone(response) as T;};
    const context={source:()=>source,online:()=>true,canPublish:()=>true,canRead:()=>readable,actorId:()=>actorId};
    const controller=kind==='document'?new DocumentPublicationController(contentId,projectId,context,()=>{},request):new DemoPublicationController(contentId,projectId,context,()=>{},request);
    return {controller,review,coverIssue,imageId,setResponse:(value:unknown)=>{response=value;},deny:()=>{readable=false;},calls:()=>calls};
}
test.each(['document','demo'] as const)('%s controller accepts exact cover issue and blocks Publish without a POST',async kind=>{
    for(const reused of [false,true]){
        const f=await fixture(kind,reused),result=await f.controller.review();
        expect(result).not.toBeNull();expect(JSON.stringify(result)).toBe(JSON.stringify(f.review));
        expect(result!.draft.cover).not.toBe(f.review.draft.cover);expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(1);
        f.controller.destroy();
    }
});
test.each(['document','demo'] as const)('%s controller rejects widened, forged, duplicate or nonexistent cover issues',async kind=>{
    for(const mutation of ['asset','location','extra','code','duplicate','no-cover','ready','count','scope','digest']){
        const f=await fixture(kind,false,mutation!=='no-cover'),bad=structuredClone(f.review);
        const issue=bad.readiness.issues[0] as {code:string;location:Record<string,unknown>;assetId:unknown};
        if(mutation==='asset')issue.assetId=f.imageId;
        if(mutation==='location')issue.location.sectionId=createId();
        if(mutation==='extra')Object.assign(issue,{privateTitle:'Private image'});
        if(mutation==='code')issue.code='image-dimensions-mismatch';
        if(mutation==='duplicate')bad.readiness.issues.push(structuredClone(issue));
        if(mutation==='ready')bad.readiness.ready=true;
        if(mutation==='count')bad.readiness.counts.mediaCount++;
        if(mutation==='scope')bad.content.projectId=createId();
        if(mutation==='digest')bad.draft.summary='Changed';
        f.setResponse(bad);expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();
        expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(1);f.controller.destroy();
    }
});
test('supported Demo crop retains the cover blocker and requires exact excluded-Guide repair issues',async()=>{
    const f=await fixture('demo');if(f.review.draft.kind!=='demo')throw Error();
    requireScreenshot(f.review.draft.chapters[0]!.screens[0]!).crop={x:0,y:0,width:.5,height:.5};
    f.review.source.draftDigest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(f.review.draft))))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const result=await f.controller.review();
    expect<unknown>(result).toEqual(f.review);expect<unknown>(result!.readiness.issues).toEqual([f.coverIssue]);
    expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(1);
    // Moving the right edge before the saved Guide introduces a separate repair.
    const screen=requireScreenshot(f.review.draft.chapters[0]!.screens[0]!);
    screen.crop!.width=.4;
    f.review.source.draftDigest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(f.review.draft))))].map(x=>x.toString(16).padStart(2,'0')).join('');
    expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();
    f.review.readiness.issues.push({code:'guide-outside-crop',location:{field:'point',chapterId:f.review.draft.chapters[0]!.id,screenId:screen.id,overlayId:screen.overlays[0]!.id}});
    const repairedReview=await f.controller.review();
    expect<unknown>(repairedReview).toEqual(f.review);expect(repairedReview!.readiness.issues).toHaveLength(2);
    expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(3);f.controller.destroy();
});
test.each(['document','demo'] as const)('%s cover review never survives current read-authority loss',async kind=>{
    const f=await fixture(kind);expect(await f.controller.review()).not.toBeNull();f.deny();
    expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();expect(f.controller.view.accessDenied).toBe(true);expect(f.calls()).toBe(1);f.controller.destroy();
});
test.each(['document','demo'] as const)('%s unauthorized review response retains generic access failure',async kind=>{
    const f=await fixture(kind);f.setResponse(new ApiError('This Content is unavailable.',404));
    expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();expect(f.controller.view.accessDenied).toBe(true);expect(f.controller.view.error).not.toContain('Cover image');f.controller.destroy();
});
test.each(['document','demo'] as const)('%s reused original can have independent cover and content-image issue locations',async kind=>{
    const f=await fixture(kind,true),draft=f.review.draft;
    const location=draft.kind==='document'?{field:'image',sectionId:draft.sections[0]!.id,blockId:draft.sections[0]!.blocks[0]!.id}:{field:'image',chapterId:draft.chapters[0]!.id,screenId:requireScreenshot(draft.chapters[0]!.screens[0]!).id};
    f.review.readiness.issues.push({code:'media-unavailable',location,assetId:f.imageId});
    const result=await f.controller.review();expect(result).not.toBeNull();expect(result!.readiness.issues).toHaveLength(2);
    expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(1);f.controller.destroy();
});

test.each(['document','demo'] as const)('%s controller rejects a malformed saved cover even with matching source hash and cover issue',async kind=>{
    for(const patch of [{privateUrl:'https://private.invalid'},{altText:' '},{decorative:false}]){
        const f=await fixture(kind),bad=structuredClone(f.review);Object.assign(bad.draft.cover!,patch);
        const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(bad.draft))))].map(x=>x.toString(16).padStart(2,'0')).join('');
        bad.source.draftDigest=digest;f.review.source.draftDigest=digest;f.setResponse(bad);
        expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();expect(await f.controller.publish()).toBeNull();expect(f.calls()).toBe(1);f.controller.destroy();
    }
});
