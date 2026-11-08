import { legacyParagraph } from './test-legacy-body';
import { requireScreenshot } from "./test-demo-screenshot";
import { test, expect } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { buildBlankDraft, createId, createDemoScreen, createDemoGuide, createDemoTextNote, getDemoTextNoteBody, deleteDemoGuide, setDemoScreenCrop, restoreDemoScreenCrop, type DemoDraft, type DemoScreen, type DemoScreenCropProposal, type DemoScreenCropOperation, } from "@ossie/shared";
import { materializeDraft } from "../../../packages/shared/src/draft-validation";
import { api, ApiError } from "./api";
import { DraftDemoScreenCropController } from "./draft-demo-screen-crop-controller";
import { DemoCropOwner } from './demo-crop-owner';
import { createDraftDemoScreenCropActions } from './draft-demo-screen-crop-actions';
async function hash(value: unknown) {
    return [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)))),
    ]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}
async function until(fn: () => boolean) {
    for (let i = 0; i < 100 && !fn(); i++)
        await new Promise((r) => setTimeout(r, 1));
    expect(fn()).toBe(true);
}
function fixture() {
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, buildBlankDraft("demo", "Demo", "Summary").state);
    const chapter = (materializeDraft(doc) as DemoDraft).chapters[0]!.id, screenId = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: "Source", altText: "Original" }, 800, 600, { chapterId: chapter, previousScreenId: null, nextScreenId: null }, {});
    const guideId = createId(), hiddenId = createId();
    const input = {
        title: "Guide",
        accessibleText: "Continue",
        point: { x: 0.25, y: 0.67 },
        destination: { type: "next" as const },
    };
    createDemoGuide(doc, guideId, input, { screenId, previousGuideId: null, nextGuideId: null }, {});
    createDemoGuide(doc, hiddenId, { ...input, title: "Hidden" }, { screenId, previousGuideId: guideId, nextGuideId: null }, {});
    deleteDemoGuide(doc, hiddenId, { screenId, previousGuideId: guideId, nextGuideId: null }, {});
    const guides = doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
    (guides.get(guideId)!.get("body") as Y.Text).insert(0, "  literal body  ");
    guides.get(guideId)!.set("bubblePlacement", "left");
    guides.get(guideId)!.set("pointerVisible", false);
    const content = {
        id: createId(),
        projectId: createId(),
        kind: "demo" as const,
        generation: 1,
        revision: 3,
    };
    const current = () => ({
        content: { ...content },
        draft: materializeDraft(doc),
    });
    const source = () => structuredClone(requireScreenshot((materializeDraft(doc) as DemoDraft).chapters[0]!.screens[0]!));
    const crop = { x: 0.4, y: 0.1, width: 0.5, height: 0.7 };
    async function saved(id: string, proposal: DemoScreenCropProposal, mutate?: (copy: Y.Doc, operation: DemoScreenCropOperation) => void) {
        const copy = new Y.Doc({ gc: false });
        Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
        const before = source();
        const after = proposal.action === "save"
            ? setDemoScreenCrop(copy, screenId, before, proposal.crop, {}, proposal.removeOverlayIds).after
            : restoreDemoScreenCrop(copy, screenId, before, proposal.action === "undo" ? original! : changed!, {}).after;
        const operation: DemoScreenCropOperation = {
            operationId: id,
            action: proposal.action,
            screenId,
            beforeDigest: await hash(before),
            afterDigest: await hash(after),
            sourceOperationId: proposal.sourceOperationId,
            generation: 1,
            revision: content.revision + 1,
            history: proposal.action === "save" ? { before, after } : null,
        };
        if (proposal.action === "save") {
            original = before;
            changed = after;
        }
        mutate?.(copy, operation);
        const result = {
            content: { ...content, revision: operation.revision },
            draft: materializeDraft(copy),
            stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
            operation,
        };
        copy.destroy();
        return result;
    }
    let original: DemoScreen | null = null, changed: DemoScreen | null = null;
    return {
        doc,
        screenId,
        guideId,
        hiddenId,
        content,
        current,
        source,
        crop,
        saved,
    };
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, options: {
    authority?: () => Promise<void>;
    older?: () => void;
    denied?: () => void;
    room?: () => boolean;
} = {}) {
    return new DraftDemoScreenCropController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => { }, options.authority ?? (async () => { }), () => true, async () => { }, request, options.denied ?? (() => { }), options.room ?? (() => true), options.older ?? (() => { }));
}
function live(f: ReturnType<typeof fixture>, mutate?: Parameters<typeof f.saved>[2]) {
    return controller(f, (async (path: string, body?: unknown) => body
        ? f.saved(path.split('/').at(-1)!, body as DemoScreenCropProposal, mutate)
        : f.current()) as typeof api);
}
test('exact absent GET requires owner fresh review using live room status even while the rendered status remains stale',async()=>{
    const f=fixture(),baseline=Y.encodeStateAsUpdate(f.doc),posts:string[]=[],checks:string[]=[],history:DemoScreenCropOperation[]=[];
    const rendered={pending:false,unknown:false,conflict:false,error:''};
    const c=controller(f,(async(path:string,body?:unknown)=>{
        if(body){posts.push(path);if(posts.length===1)throw new ApiError('Lost response');return f.saved(path.split('/').at(-1)!,body as DemoScreenCropProposal);}
        if(!path.includes('/demo-screen-crop-operations/'))return f.current();
        checks.push(path);return {...f.current(),stateBase64:Buffer.from(baseline).toString('base64'),operation:null};
    }) as typeof api);
    const room={content:f.content,doc:f.doc,denied:false,stale:false,undo:{stopCapturing:()=>{}},history:{busy:false,confirmDemoScreenCrop:(operation:DemoScreenCropOperation)=>history.push(operation)},demoScreenCrops:c};
    const actions=createDraftDemoScreenCropActions(()=>room as never);
    const owner=new DemoCropOwner({scope:()=>({actor:'actor',route:'/draft',source:actions.getDemoScreenCropScope()}),operation:()=>actions.getDemoScreenCropOperation()??rendered,review:actions.reviewDemoScreenCrop,save:actions.saveDemoScreenCrop,changed:()=>{}});
    try {
        expect(await owner.open(f.screenId)).toBe(true);const first=owner.snapshot()!.owner;expect(owner.apply(first,f.crop,true)).toBe(true);
        const saving=owner.save(first,true);await until(()=>c.view.unknown);
        expect(owner.discard(first)).toBe(false);expect(await owner.save(first,true)).toBeNull();expect(posts).toHaveLength(1);
        await c.check();expect(await saving).toBeNull();expect(rendered.conflict).toBe(false);expect(c.view.conflict).toBe(true);
        expect(owner.snapshot()).toMatchObject({candidate:f.crop,reviewRequired:true,saving:false});expect(history).toHaveLength(0);
        expect(checks).toEqual([`${posts[0]}?generation=1`]);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
        c.dismissError();expect(c.view.conflict).toBe(false);expect(owner.apply(first,f.crop,true)).toBe(false);expect(await owner.save(first,true)).toBeNull();expect(posts).toHaveLength(1);
        expect(await owner.reviewCurrent(first)).toBe(true);const fresh=owner.snapshot()!.owner;
        expect(await owner.save(fresh,true)).toBeNull();expect(owner.apply(fresh,f.crop,true)).toBe(true);expect(await owner.save(fresh,true)).toBe(f.screenId);
        expect(posts).toHaveLength(2);expect(checks).toHaveLength(1);expect(history).toHaveLength(1);expect(owner.snapshot()).toBeNull();
    } finally {owner.retire();c.destroy();f.doc.destroy();}
});
test('Crop review freezes exact full source and revision, Save/Clear retain original and Guide geometry', async () => {
    const f = fixture(), c = live(f), before = f.source(), root = f.doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screenId)!, guides = root.get('overlays') as Y.Map<Y.Map<unknown>>, guide = guides.get(f.guideId)!, point = guide.get('point'), body = guide.get('body');
    const review = await c.review(f.screenId);
    expect(review.screen).toEqual(before);
    expect(review.revision).toBe(3);
    const operation = await c.save(f.screenId, review.screen, f.crop, review.revision);
    expect(operation.history!.before).toEqual(before);
    expect(f.source()).toEqual({ ...before, crop: f.crop });
    expect(guide.get('point')).toBe(point);
    expect(guide.get('body')).toBe(body);
    expect(guides.get(f.hiddenId)!.get('deleted')).toBe(true);
    f.content.revision = 4;
    const clear = await c.save(f.screenId, f.source(), null, 4);
    expect(clear.action).toBe('save');
    expect(Object.hasOwn(f.source(), 'crop')).toBe(false);
    expect(f.source()).toEqual(before);
    f.content.revision = 5;
    const undo = await c.inverse({ screenId: f.screenId, sourceOperationId: clear.operationId, ...clear.history! }, 'undo', clear.operationId);
    expect(undo.sourceOperationId).toBe(clear.operationId);
    expect(undo.history).toBe(null);
    expect(f.source().crop).toEqual(f.crop);
    f.content.revision = 6;
    await c.inverse({ screenId: f.screenId, sourceOperationId: clear.operationId, ...clear.history! }, 'redo', undo.operationId);
    expect(f.source()).toEqual(before);
    expect((root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screenId)).toBe(screen);
    c.destroy();
    f.doc.destroy();
});
test('Save freezes caller review/candidate before fresh authority and stale revision never POSTs', async () => {
    const f = fixture(), before = f.source(), crop = { ...f.crop }, c = live(f);
    const pending = c.save(f.screenId, before, crop, 3);
    before.altText = 'caller mutation';
    crop.width = .1;
    const operation = await pending;
    expect(operation.history!.before.altText).toBe('Original');
    expect(operation.history!.after.crop).toEqual(f.crop);
    let posts = 0;
    const stale = controller(f, (async (_path: string, body?: unknown) => { if (body)
        posts++; return f.current(); }) as typeof api);
    await expect(stale.save(f.screenId, f.source(), null, 2)).rejects.toThrow('changed');
    expect(posts).toBe(0);
    c.destroy();
    stale.destroy();
    f.doc.destroy();
});
for (const forged of ['extra', 'history', 'digest', 'source', 'projection', 'point-native', 'body-native', 'alt-native', 'order-native', 'hidden-native', 'summary-native', 'appearance-tombstone'] as const)
    test(`forged ${forged} Crop receipt never merges and remains unknown`, async () => {
        const f = fixture(), baseline = Y.encodeStateAsUpdate(f.doc);
        let posts = 0;
        const c = controller(f, (async (path: string, input?: unknown) => {
            if (!input)
                return f.current();
            posts++;
            const value = await f.saved(path.split('/').at(-1)!, input as DemoScreenCropProposal, (copy, operation) => {
                const root = copy.getMap('draft'), guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.guideId)!, screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screenId)!;
                if (forged === 'extra')
                    Object.assign(operation, { extra: true });
                if (forged === 'history')
                    operation.history!.before.altText = 'different';
                if (forged === 'digest')
                    operation.afterDigest = '0'.repeat(64);
                if (forged === 'source')
                    operation.sourceOperationId = crypto.randomUUID();
                if (forged === 'point-native')
                    guide.set('point', new Y.Map(Object.entries((guide.get('point') as Y.Map<number>).toJSON())));
                if (forged === 'body-native')
                    guide.set('body', new Y.Text((guide.get('body') as Y.Text).toString()));
                if (forged === 'alt-native')
                    screen.set('altText', new Y.Text('Original'));
                if (forged === 'order-native') {
                    const order = new Y.Array<string>();
                    order.push((screen.get('overlayOrder') as Y.Array<string>).toArray());
                    screen.set('overlayOrder', order);
                }
                if (forged === 'hidden-native') {
                    const hidden = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.hiddenId)!;
                    hidden.set('body', new Y.Text((hidden.get('body') as Y.Text).toString()));
                }
                if (forged === 'summary-native')
                    root.set('summary', new Y.Text('Summary'));
                if (forged === 'appearance-tombstone') {
                    const hidden = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.hiddenId)!;
                    hidden.set('bubblePlacement', 'left');
                    hidden.delete('bubblePlacement');
                }
            });
            if (forged === 'projection')
                requireScreenshot((value.draft as DemoDraft).chapters[0]!.screens[0]!).width = 999;
            return value;
        }) as typeof api);
        const pending = c.save(f.screenId, f.source(), f.crop, 3).catch(e => e);
        await until(() => c.view.unknown);
        expect(posts).toBe(1);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
        c.dismissError();
        expect(c.view.unknown).toBe(true);
        c.destroy();
        expect((await pending).message).toContain('closed');
        f.doc.destroy();
    });
for(const removing of [false,true])test(`lost response recovery GETs exact UUID and preserves ${removing?'confirmed removal':'crop-only'} source receipt`, async () => {
    const f = fixture();
    let saved: Awaited<ReturnType<typeof f.saved>>, posts = 0, checks = 0, id = '';
    const c = controller(f, (async (path: string, input?: unknown) => {
        if (input) {
            posts++;
            id = path.split('/').at(-1)!;
            saved = await f.saved(id, input as DemoScreenCropProposal);
            throw new ApiError('lost');
        }
        if (!path.includes('crop-operations'))
            return f.current();
        checks++;
        expect(path).toContain(`${id}?generation=1`);
        const copy = new Y.Doc({ gc: false });
        Y.applyUpdate(copy, Buffer.from(saved!.stateBase64, 'base64'));
        (copy.getMap('draft').get('summary') as Y.Text).insert(7, ' peer');
        const value = { ...saved!, content: { ...saved!.content, revision: 5 }, draft: materializeDraft(copy), stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString('base64') };
        copy.destroy();
        return value;
    }) as typeof api);
    const ids=removing?[f.guideId]:undefined;
    const promise = c.save(f.screenId, f.source(), f.crop, 3,ids);
    if(ids)ids[0]=createId();
    await until(() => c.view.unknown);
    await c.check();
    const op = await promise;
    expect(op.history!.before.crop).toBeUndefined();
    expect(f.source().crop).toEqual(f.crop);
    expect(f.source().overlays.map(overlay=>overlay.id)).toEqual(removing?[]:[f.guideId]);
    expect((materializeDraft(f.doc) as DemoDraft).summary).toBe('Summary peer');
    expect(posts).toBe(1);
    expect(checks).toBe(1);
    c.destroy();
    f.doc.destroy();
});
for (const absent of [true, false])
    test(`retired generation ${absent ? 'absence' : 'receipt'} settles without merging`, async () => {
        const f = fixture(), baseline = Y.encodeStateAsUpdate(f.doc);
        let saved: Awaited<ReturnType<typeof f.saved>>, older = 0, posts = 0;
        const c = controller(f, (async (path: string, input?: unknown) => {
            if (input) {
                posts++;
                saved = await f.saved(path.split('/').at(-1)!, input as DemoScreenCropProposal);
                throw new ApiError('lost');
            }
            if (!path.includes('crop-operations'))
                return f.current();
            return { ...saved!, operation: absent ? null : saved!.operation, content: { ...f.content, generation: 2, revision: 1 } };
        }) as typeof api, { older: () => older++ });
        const pending = c.save(f.screenId, f.source(), f.crop, 3).catch(e => e);
        await until(() => c.view.unknown);
        await c.check();
        expect((await pending).message).toContain('earlier Draft');
        expect(older).toBe(1);
        expect(posts).toBe(1);
        expect(c.view.unknown).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
        c.destroy();
        f.doc.destroy();
    });
test('room disposal rejects POST immediately and late saved bytes cannot merge', async () => {
    const f = fixture(), baseline = Y.encodeStateAsUpdate(f.doc);
    let finish: ((value: unknown) => void) | undefined, saved: Awaited<ReturnType<typeof f.saved>>;
    const c = controller(f, (async (path: string, input?: unknown) => { if (!input)
        return f.current(); saved = await f.saved(path.split('/').at(-1)!, input as DemoScreenCropProposal); return new Promise<unknown>(resolve => finish = resolve); }) as typeof api);
    const pending = c.save(f.screenId, f.source(), f.crop, 3).catch(e => e);
    await until(() => !!finish);
    c.destroy();
    expect((await pending).message).toContain('closed');
    finish!(saved!);
    await new Promise(r => setTimeout(r, 1));
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
    f.doc.destroy();
});
test('POST null receipt is unconfirmed until exact GET establishes absence', async () => {
    const f = fixture(), baseline = Y.encodeStateAsUpdate(f.doc);
    let posts = 0, checks = 0;
    const c = controller(f, (async (path: string, input?: unknown) => {
        if (!input && !path.includes('crop-operations'))
            return f.current();
        if (input)
            posts++;
        else
            checks++;
        return { ...f.current(), stateBase64: Buffer.from(baseline).toString('base64'), operation: null };
    }) as typeof api);
    const pending = c.save(f.screenId, f.source(), f.crop, 3).catch(e => e);
    await until(() => c.view.unknown);
    expect(c.view.conflict).toBe(false);
    expect(posts).toBe(1);
    expect(checks).toBe(0);
    await c.check();
    expect((await pending).message).toContain('no saved receipt');
    expect(checks).toBe(1);
    expect(posts).toBe(1);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
    c.destroy();
    f.doc.destroy();
});
test('Crop accepts mixed rich Text note native identity without replacing prose', async () => {
    const f = fixture(), id = createId();
    createDemoTextNote(f.doc, id, { title: 'Rich caption', rect: { x: .1, y: .2, width: .3, height: .4 } }, { screenId: f.screenId, previousOverlayId: f.guideId, nextOverlayId: null }, {});
    const fragment = getDemoTextNoteBody(f.doc, id), paragraph = legacyParagraph(fragment), text = new Y.XmlText();
    text.insert(0, 'Literal prose', { bold: {} });
    paragraph.insert(0, [text]);
    const before = f.source(), c = live(f), pending = c.save(f.screenId, before, f.crop, 3);
    let settled = false;
    void pending.then(() => settled = true).catch(() => { });
    await until(() => settled || c.view.unknown);
    expect(c.view.unknown).toBe(false);
    await pending;
    expect(getDemoTextNoteBody(f.doc, id)).toBe(fragment);
    expect(fragment.get(0)).toBe(paragraph);
    expect(paragraph.get(0)).toBe(text);
    expect(f.source().overlays).toEqual(before.overlays);
    c.destroy();
    f.doc.destroy();
});
test('recovery authorizes before exact GET; session denial clears private attempt', async () => {
    const f = fixture();
    let authorities = 0, checks = 0, denied = 0;
    const c = controller(f, (async (path: string, input?: unknown) => { if (input)
        throw new ApiError('lost'); if (path.includes('crop-operations'))
        checks++; return f.current(); }) as typeof api, { authority: async () => { if (++authorities === 3)
            throw new ApiError('expired', 401); }, denied: () => denied++ });
    const pending = c.save(f.screenId, f.source(), f.crop, 3).catch(e => e);
    await until(() => c.view.unknown);
    await c.check();
    expect((await pending).message).toBe('expired');
    expect(checks).toBe(0);
    expect(denied).toBe(1);
    expect(c.view.unknown).toBe(false);
    c.destroy();
    f.doc.destroy();
});
test('room retirement after POST confirms receipt but merges no old-room state', async () => {
    const f = fixture(), baseline = Y.encodeStateAsUpdate(f.doc);
    let current = true;
    const c = controller(f, (async (path: string, input?: unknown) => { if (!input)
        return f.current(); const saved = await f.saved(path.split('/').at(-1)!, input as DemoScreenCropProposal); current = false; return saved; }) as typeof api, { room: () => current });
    await expect(c.save(f.screenId, f.source(), f.crop, 3)).rejects.toThrow('no longer current');
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
    expect(c.view.unknown).toBe(false);
    c.destroy();
    f.doc.destroy();
});
test('destroy rejects outstanding review before its network response', async () => {
    const f = fixture();
    let finish: ((value: unknown) => void) | undefined;
    const c = controller(f, (async () => new Promise<unknown>(resolve => finish = resolve)) as typeof api);
    const pending = c.review(f.screenId).catch(e => e);
    await until(() => !!finish);
    c.destroy();
    const result = await Promise.race([pending, new Promise(resolve => setTimeout(() => resolve('still pending'), 15))]);
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toContain('closed');
    finish!(f.current());
    f.doc.destroy();
});
test('Clear receipt cannot replace original crop absence tombstone with another equal absence', async () => {
    const f = fixture(), first = live(f);
    await first.save(f.screenId, f.source(), f.crop, 3);
    first.destroy();
    f.content.revision = 4;
    const baseline = Y.encodeStateAsUpdate(f.doc), screen = (f.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.screenId)!, owner = { ...screen._map.get('crop')!.id };
    const c = live(f, copy => { const source = (copy.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.screenId)!; source.set('crop', { x: 0, y: 0, width: 1, height: 1 }); source.delete('crop'); });
    const pending = c.save(f.screenId, f.source(), null, 4).catch(e => e);
    await until(() => c.view.unknown);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(baseline);
    expect(screen._map.get('crop')!.id).toEqual(owner);
    c.destroy();
    expect((await pending).message).toContain('closed');
    f.doc.destroy();
});


test('confirmed crop removal uses one receipt and atomic Undo restores the same native overlay containers', async () => {
  const f=fixture(),c=live(f),before=f.source(),root=f.doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>;
  const guide=overlays.get(f.guideId)!,body=guide.get('body'),point=guide.get('point');
  try {
    const operation=await c.save(f.screenId,before,f.crop,3,[f.guideId]);
    expect(operation.history!.after.overlays).toEqual([]);expect(f.source().overlays).toEqual([]);
    expect(guide.get('deleted')).toBe(true);expect(overlays.get(f.guideId)).toBe(guide);expect(guide.get('body')).toBe(body);expect(guide.get('point')).toBe(point);
    f.content.revision=4;
    const undo=await c.inverse({screenId:f.screenId,sourceOperationId:operation.operationId,...operation.history!},'undo',operation.operationId);
    expect(undo.action).toBe('undo');expect(f.source()).toEqual(before);expect(overlays.get(f.guideId)).toBe(guide);expect(guide.get('body')).toBe(body);
    expect(overlays.get(f.hiddenId)!.get('deleted')).toBe(true);
  } finally {c.destroy();f.doc.destroy();}
});
