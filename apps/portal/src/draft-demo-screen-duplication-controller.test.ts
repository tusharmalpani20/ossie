import { legacyParagraph } from './test-legacy-body';
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import { buildCaptureDraft, createId, decodeDraft, createDemoGuide, createDemoCardScreen, createDemoCta, createDemoHighlight, createDemoTextNote, deleteDemoGuide, type DemoDraft, type DemoScreenOperation } from '@ossie/shared';
import { duplicateDemoScreen } from '../../../packages/shared/src/demo-screen-duplication';
import { DraftDemoScreenController } from './draft-demo-screen-controller';
import { api, ApiError } from './api';
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function until(fn: () => boolean) { for (let i = 0; i < 100 && !fn(); i++)
    await Bun.sleep(1); expect(fn()).toBe(true); }
function fixture() {
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', 'Source summary', [{ assetId: createId(), width: 800, height: 600, instruction: 'Open source', altText: 'Original screenshot', sourceUrl: null, click: { x: .2, y: .7 } }]).state);
    const source = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft).chapters[0]!.screens[0]!;
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const placement = { chapterId: draft.chapters[0]!.id, previousScreenId: source.id, nextScreenId: null };
    const content = { id: createId(), projectId: createId(), kind: 'demo' as const, generation: 1, revision: 3 };
    const target = createId(), guideIds = source.overlays.map(() => createId());
    const current = () => ({ content, draft: decodeDraft(Y.encodeStateAsUpdate(doc)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64') });
    async function saved(uuid: string, bad = '', generation = 1, revision = 4) {
        const copy = new Y.Doc({ gc: false });
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
        try {
            const changed = duplicateDemoScreen(copy, target, source.id, guideIds, placement, {});
            const operation: any = { operationId: uuid, action: 'duplicate', screenId: target, placement: { ...placement }, screenDigest: await sha(JSON.stringify(changed.screen)), sourceOperationId: null, generation: 1, revision: 4, duplicateSource: { screenId: source.id, screenDigest: await sha(JSON.stringify(source)), guideIds: [...guideIds] } };
            if (bad === 'source')
                operation.duplicateSource.screenId = createId();
            if (bad === 'sourceDigest')
                operation.duplicateSource.screenDigest = '0'.repeat(64);
            if (bad === 'targetDigest')
                operation.screenDigest = '0'.repeat(64);
            if (bad === 'guideIds')
                operation.duplicateSource.guideIds = [createId()];
            if (bad === 'collision')
                operation.screenId = source.id;
            if (bad === 'extra')
                operation.duplicateSource.extra = true;
            const guideMap = (copy.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guideIds[0]!)!;
            if (bad === 'nativeOwner') {
                guideMap.delete('screenId');
                guideMap.delete('deleted');
            }
            if (bad === 'nativeBody')
                guideMap.set('body', '');
            if (bad === 'hiddenGuide') {
                const id = createId(), gap = { screenId: target, previousGuideId: guideIds[0]!, nextGuideId: null };
                createDemoGuide(copy, id, { title: 'Extra hidden', accessibleText: 'Extra hidden', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, gap, {});
                deleteDemoGuide(copy, id, gap, {});
            }
            return { ...current(), content: { ...content, generation, revision }, draft: decodeDraft(Y.encodeStateAsUpdate(copy)), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64'), operation };
        }
        finally {
            copy.destroy();
        }
    }
    const controller = (request: typeof api, flush = async () => { }, older = () => { }) => new DraftDemoScreenController(content.id, 1, doc, { unsyncedChanges: 0, flushPendingUpdates() { } } as HocuspocusProvider, () => { }, async () => { }, () => true, flush, request, () => { }, () => true, older);
    return { doc, source, placement, content, current, saved, controller };
}
test('Screen duplication freezes complete source and gap before flush and checks lost success by exact GET', async () => {
    const f = fixture();
    let release = () => { }, posts = 0, gets = 0, uuid = '';
    const c = f.controller((async (path: string, body?: unknown) => {
        if (path.endsWith(f.content.id))
            return f.current();
        if (body) {
            posts++;
            uuid = path.split('/').at(-1)!;
            expect(body).toEqual({ generation: 1, action: 'duplicate', screenId: f.source.id, screen: null, placement: f.placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
            throw new ApiError('Lost response');
        }
        gets++;
        expect(path).toBe(`/api/contents/${f.content.id}/demo-screen-operations/${uuid}?generation=1`);
        return f.saved(uuid);
    }) as typeof api, () => new Promise<void>(r => { release = r; }));
    const callerSource = structuredClone(f.source), callerGap = { ...f.placement };
    try {
        const result = c.duplicate(f.source.id, callerGap, 3, callerSource);
        callerSource.title = 'Caller changed title';
        requireGuide(callerSource.overlays[0]!).point.x = .9;
        callerGap.chapterId = createId();
        release();
        await until(() => c.view.unknown);
        await c.check();
        const operation = await result;
        expect(posts).toBe(1);
        expect(gets).toBe(1);
        expect(operation.action).toBe('duplicate');
        const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft;
        expect(draft.chapters[0]!.screens.map(s => s.title)).toEqual(['Open source', 'Open source']);
        expect(requireGuide(draft.chapters[0]!.screens[1]!.overlays[0]!).point).toEqual({ x: .2, y: .7 });
        expect(c.view.unknown).toBe(false);
    }
    finally {
        c.destroy();
        f.doc.destroy();
    }
});
test.each(['welcome','finish','mixed-screenshot'] as const)('%s duplicate confirms actual copied native Overlays without assuming every kind has a Guide body',async(kind)=>{
 const f=fixture(),server=new Y.Doc({gc:false});
 const read=()=>{const draft=decodeDraft(Y.encodeStateAsUpdate(f.doc));if(draft.kind!=='demo')throw Error('Expected Demo');return draft;};
 let sourceId=f.source.id;
 if(kind==='mixed-screenshot'){
  const ctaId=createId(),highlightId=createId(),noteId=createId(),rect={x:.1,y:.2,width:.3,height:.2};
  createDemoCta(f.doc,ctaId,{title:'CTA',accessibleText:'Open target',rect,style:'primary',destination:{type:'finish'}},{screenId:sourceId,previousOverlayId:f.source.overlays[0]!.id,nextOverlayId:null},{});
  createDemoHighlight(f.doc,highlightId,{title:'Highlight',tooltip:'Read target',rect,style:'outline',intensity:'medium',color:'primary'},{screenId:sourceId,previousOverlayId:ctaId,nextOverlayId:null},{});
  createDemoTextNote(f.doc,noteId,{title:'Text note',rect},{screenId:sourceId,previousOverlayId:highlightId,nextOverlayId:null},{});
  const body=((f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(noteId)!.get('body') as Y.XmlFragment),text=new Y.XmlText();text.insert(0,'Literal rich prose',{bold:{}});legacyParagraph(body).insert(0,[text]);
 }else{
  sourceId=createId();createDemoCardScreen(f.doc,sourceId,createId(),{cardKind:kind,title:' Literal card ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Literal rich card prose',marks:[{type:'bold'}]}]}]},action:{title:' Continue ',accessibleText:' Continue walkthrough ',style:'primary',destination:kind==='welcome'?{type:'screen',screenId:sourceId}:{type:'finish'}}},{chapterId:f.placement.chapterId,previousScreenId:f.source.id,nextScreenId:null},{});
 }
 const source=structuredClone(read().chapters[0]!.screens.find(screen=>screen.id===sourceId)!),target=createId(),ids=source.overlays.map(()=>createId()),placement={chapterId:f.placement.chapterId,previousScreenId:sourceId,nextScreenId:null};
 Y.applyUpdate(server,Y.encodeStateAsUpdate(f.doc));const serverResult:{copied:ReturnType<typeof duplicateDemoScreen>|null}={copied:null};let posts=0;
 const c=f.controller((async(path:string,body?:unknown)=>{
  if(!body)return {...f.current(),draft:read()};posts++;const copied=duplicateDemoScreen(server,target,sourceId,ids,placement,{});serverResult.copied=copied;
  const operation:DemoScreenOperation={operationId:path.split('/').at(-1)!,action:'duplicate',screenId:target,placement,screenDigest:await sha(JSON.stringify(copied.screen)),sourceOperationId:null,generation:1,revision:4,duplicateSource:{screenId:sourceId,screenDigest:await sha(JSON.stringify(source)),guideIds:ids}};
  return {...f.current(),content:{...f.content,revision:4},draft:decodeDraft(Y.encodeStateAsUpdate(server)),stateBase64:Buffer.from(Y.encodeStateAsUpdate(server)).toString('base64'),operation};
 }) as typeof api);
 const pending=c.duplicate(sourceId,placement,3,source);
 try{
  await until(()=>!c.view.pending);expect(c.view.unknown).toBe(false);const receipt=await pending;expect(posts).toBe(1);expect(receipt.duplicateSource?.guideIds).toEqual(ids);
  if(!serverResult.copied)throw Error('Expected native copy');expect(read().chapters[0]!.screens.find(screen=>screen.id===target)).toEqual(serverResult.copied.screen);
  const root=f.doc.getMap('draft'),screens=root.get('screens') as Y.Map<Y.Map<unknown>>,overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,copy=screens.get(target)!,original=screens.get(sourceId)!;
  expect(copy.get('overlayOrder')).not.toBe(original.get('overlayOrder'));expect((copy.get('overlayOrder') as Y.Array<string>).toArray()).toEqual(ids);
  for(const [index,id] of ids.entries()){const overlay=overlays.get(id)!,old=overlays.get(source.overlays[index]!.id)!;expect(overlay.get('screenId')).toBe(target);expect(overlay.get('deleted')).toBe(false);expect(overlay).not.toBe(old);expect(overlay.get('title')).not.toBe(old.get('title'));if(overlay.get('type')==='text')expect(overlay.get('body')).not.toBe(old.get('body'));}
  if(kind!=='mixed-screenshot'){expect(copy.get('body')).not.toBe(original.get('body'));expect(copy.has('assetId')).toBe(false);expect(copy.has('width')).toBe(false);if(kind==='welcome')expect((overlays.get(ids[0]!)!.get('destination') as Y.Map<unknown>).toJSON()).toEqual({type:'screen',screenId:target});}
 }finally{c.destroy();await pending.catch(()=>{});server.destroy();f.doc.destroy();}
});
test('Screen duplication rejects forged immutable source/copy identity before any room merge', async () => {
    for (const bad of ['source', 'sourceDigest', 'targetDigest', 'guideIds', 'collision', 'extra']) {
        const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
        const c = f.controller((async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split('/').at(-1)!, bad)) as typeof api);
        try {
            const pending = c.duplicate(f.source.id, f.placement, 3, f.source);
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
            expect(c.view.error.length).toBeGreaterThan(0);
            c.destroy();
            await expect(pending).rejects.toThrow();
        }
        finally {
            c.destroy();
            f.doc.destroy();
        }
    }
});
test('Screen duplication verifies immutable copied digest for newer or retired current Drafts without merging old generation', async () => {
    for (const generation of [1, 2]) {
        const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
        let retired = 0;
        const c = f.controller((async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split('/').at(-1)!, 'targetDigest', generation, 9)) as typeof api, undefined, () => { retired++; });
        try {
            const result = c.duplicate(f.source.id, f.placement, 3, f.source);
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
            if (generation === 2)
                expect(retired).toBeGreaterThan(0);
            c.destroy();
            await expect(result).rejects.toThrow();
        }
        finally {
            c.destroy();
            f.doc.destroy();
        }
    }
});
test('Screen duplication requires the same reviewed revision and full current source before POST', async () => {
    for (const changed of ['revision', 'payload']) {
        const f = fixture();
        let posts = 0;
        const before = Y.encodeStateAsUpdate(f.doc);
        const c = f.controller((async (path: string, body?: unknown) => { if (body) {
            posts++;
            throw Error('Unexpected POST');
        } const receipt = f.current(); if (changed === 'revision')
            receipt.content = { ...receipt.content, revision: 4 };
        else
            requireGuide((receipt.draft as DemoDraft).chapters[0]!.screens[0]!.overlays[0]!).accessibleText = 'Peer instruction'; return receipt; }) as typeof api);
        try {
            await expect(c.duplicate(f.source.id, f.placement, 3, f.source)).rejects.toThrow('source Screen changed');
            expect(posts).toBe(0);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
            expect(c.view.pending).toBe(false);
        }
        finally {
            c.destroy();
            f.doc.destroy();
        }
    }
});
test('valid historical duplicate receipt settles generation retirement without merging old copied state', async () => {
    const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
    let retired = 0;
    const c = f.controller((async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split('/').at(-1)!, '', 2, 9)) as typeof api, undefined, () => { retired++; });
    try {
        await expect(c.duplicate(f.source.id, f.placement, 3, f.source)).rejects.toThrow('earlier Draft');
        expect(retired).toBeGreaterThan(0);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        expect(c.view.unknown).toBe(false);
    }
    finally {
        c.destroy();
        f.doc.destroy();
    }
});
test('exact duplication receipt rejects digest-preserving missing native Guide ownership/body or extra hidden owned Guides', async () => {
    for (const bad of ['nativeOwner', 'nativeBody', 'hiddenGuide']) {
        const f = fixture(), before = Y.encodeStateAsUpdate(f.doc);
        const c = f.controller((async (path: string) => path.endsWith(f.content.id) ? f.current() : f.saved(path.split('/').at(-1)!, bad)) as typeof api);
        try {
            const pending = c.duplicate(f.source.id, f.placement, 3, f.source);
            await until(() => c.view.unknown);
            expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
            c.destroy();
            await expect(pending).rejects.toThrow();
        }
        finally {
            c.destroy();
            f.doc.destroy();
        }
    }
});
