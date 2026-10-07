import * as Y from 'yjs';
import type { DemoDraft, DemoScreen, DemoScreenshotScreen, DemoScreenInput } from './draft-types';
import { draftId, draftDimension, invalidDraft, materializeDraft, materializeDemoScreen, validateDemoScreenInput, DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES } from './draft-validation';
import {initialDemoCard,createDemoCardNative,type DemoCardInput,type DemoCardScreen} from './demo-card-model';
import { DocumentMoveConflict } from './document-ordering';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';
export type DemoScreenRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    screen: DemoScreen;
};
export function initialDemoScreen(id: string, input: DemoScreenInput, width: number, height: number): DemoScreenshotScreen {
    const normalized = validateDemoScreenInput(input);
    return { id: draftId(id), title: normalized.title, assetId: normalized.assetId, altText: normalized.altText, width: draftDimension(width), height: draftDimension(height), fit: 'contain', overlays: [] };
}
export function canonicalInitialDemoScreen(id: string, input: DemoScreenInput, width: number, height: number): string { return JSON.stringify(initialDemoScreen(id, input, width, height)); }
export function demoScreenRecords(doc: Y.Doc): DemoScreenRecord[] {
    if (materializeDraft(doc).kind !== 'demo')
        return [];
    const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>, overlays = root.get('overlays') as Y.Map<unknown>;
    return [...screens].map(([id, screen]) => ({ id, managed: screen.has('deleted'), deleted: screen.get('deleted') === true, screen: materializeDemoScreen(id, screen, overlays) })).sort((a, b) => a.id.localeCompare(b.id));
}
export function demoScreenPlacement(draft: DemoDraft, id: string): DemoScreenPlacement {
    draftId(id);
    for (const chapter of draft.chapters) {
        const index = chapter.screens.findIndex(s => s.id === id);
        if (index >= 0)
            return { chapterId: chapter.id, previousScreenId: chapter.screens[index - 1]?.id ?? null, nextScreenId: chapter.screens[index + 1]?.id ?? null };
    }
    throw new DocumentMoveConflict();
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const root = doc.getMap('draft');
    return { draft, root, screens: root.get('screens') as Y.Map<Y.Map<unknown>>, chapters: root.get('chapters') as Y.Map<Y.Map<unknown>>, overlays: root.get('overlays') as Y.Map<unknown> };
}
function gap(draft: DemoDraft, raw: DemoScreenPlacement) {
    const placement = validateDemoScreenPlacement(raw), chapter = draft.chapters.find(c => c.id === placement.chapterId);
    if (!chapter)
        throw new DocumentMoveConflict();
    const ids = chapter.screens.map(s => s.id), index = placement.nextScreenId === null ? ids.length : ids.indexOf(placement.nextScreenId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousScreenId || (ids[index] ?? null) !== placement.nextScreenId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
export function createDemoScreen(doc: Y.Doc, id: string, input: DemoScreenInput, width: number, height: number, raw: DemoScreenPlacement, origin: object) {
    const screen = initialDemoScreen(id, input, width, height), { draft, screens, chapters, overlays } = state(doc, origin);
    if (screens.has(id) || chapters.has(id) || overlays.has(id) || screens.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw);
    doc.transact(() => {
        screens.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text(screen.title)], ['assetId', screen.assetId], ['altText', new Y.Text(screen.altText)], ['width', width], ['height', height], ['fit', 'contain'], ['overlayOrder', new Y.Array<string>()], ['deleted', false]]));
        (chapters.get(placement.chapterId)!.get('screenOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, screen };
}
function insertCard(doc:Y.Doc,screen:DemoCardScreen,placement:DemoScreenPlacement,index:number,origin:object){
    const root=doc.getMap('draft'),native=createDemoCardNative(screen);
    doc.transact(()=>{
        (root.get('screens') as Y.Map<unknown>).set(screen.id,native.screen);
        (root.get('overlays') as Y.Map<unknown>).set(screen.overlays[0].id,native.action);
        ((root.get('chapters') as Y.Map<Y.Map<unknown>>).get(placement.chapterId)!.get('screenOrder') as Y.Array<string>).insert(index,[screen.id]);
    },origin);
}
/** Preflight the complete retained state before inserting the owned body and CTA together. */
export function createDemoCardScreen(doc:Y.Doc,id:string,actionId:string,input:DemoCardInput,raw:DemoScreenPlacement,origin:object):{screen:DemoCardScreen;placement:DemoScreenPlacement}{
    const screen=initialDemoCard(id,actionId,input),{draft,screens,chapters,overlays}=state(doc,origin);
    if([id,actionId].some(key=>screens.has(key)||chapters.has(key)||overlays.has(key))||screens.size>=DRAFT_MAX_ACTIONS||overlays.size>=DRAFT_MAX_ACTIONS)return invalidDraft();
    const {placement,index}=gap(draft,raw),candidate=new Y.Doc({gc:doc.gc,gcFilter:doc.gcFilter});
    try{
        Y.applyUpdate(candidate,Y.encodeStateAsUpdate(doc));
        // Matching allocation preserves the encoded-byte budget of the live insertion.
        candidate.clientID=doc.clientID;
        insertCard(candidate,screen,placement,index,origin);
        if(Y.encodeStateAsUpdate(candidate).byteLength>DRAFT_MAX_STATE_BYTES)return invalidDraft();
        materializeDraft(candidate);
    }finally{candidate.destroy();}
    insertCard(doc,screen,placement,index,origin);
    return {screen,placement};
}
function hideScreen(doc: Y.Doc, id: string, raw: DemoScreenPlacement, origin: object, deletion: boolean) {
    const { draft, screens, chapters, overlays } = state(doc, origin), placement = validateDemoScreenPlacement(raw), screen = screens.get(draftId(id));
    if (!screen || (deletion ? screen.get('deleted') === true : screen.get('deleted') !== false) || JSON.stringify(demoScreenPlacement(draft, id)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const value = materializeDemoScreen(id, screen, overlays), order = chapters.get(placement.chapterId)!.get('screenOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    // Removing a final screen cannot silently make an earlier captured Next terminal.
    const visible = draft.chapters.flatMap(c => c.screens).filter(s => s.id !== id);
    if (!deletion && visible.at(-1)?.overlays.some(o => (o.type === 'guide' || o.type === 'cta') && o.destination.type === 'next'))
        throw new DocumentMoveConflict();
    doc.transact(() => { order.delete(index, 1); screen.set('deleted', true); }, origin);
    return { placement, screen: value };
}
/** Hidden parent ownership prevents separately exposing a retained child. */
export function hiddenDemoChapterOwner(doc: Y.Doc, screenId: string): string | null {
    const chapters = doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
    for (const [id, chapter] of chapters) if (chapter.get('deleted') === true && (chapter.get('screenOrder') as Y.Array<string>).toArray().includes(screenId)) return id;
    return null;
}
function restoreScreen(doc: Y.Doc, id: string, raw: DemoScreenPlacement, origin: object, deletion: boolean) {
    const { draft, screens, chapters, overlays } = state(doc, origin), screen = screens.get(draftId(id));
    if (!screen || screen.get('deleted') !== true || hiddenDemoChapterOwner(doc, id))
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), value = materializeDemoScreen(id, screen, overlays);
    const chapterIndex = draft.chapters.findIndex(chapter => chapter.id === placement.chapterId);
    const chapter = draft.chapters[chapterIndex]!;
    const isTerminal = index === chapter.screens.length && draft.chapters.slice(chapterIndex + 1).every(next => next.screens.length === 0);
    if (!deletion && isTerminal && value.overlays.some(o => (o.type === 'guide' || o.type === 'cta') && o.destination.type === 'next'))
        throw new DocumentMoveConflict();
    doc.transact(() => { screen.set('deleted', false); (chapters.get(placement.chapterId)!.get('screenOrder') as Y.Array<string>).insert(index, [id]); }, origin);
    return { placement, screen: value };
}
/** Insertion history retains its existing navigation constraints. */
export function removeDemoScreen(doc: Y.Doc, id: string, placement: DemoScreenPlacement, origin: object) { return hideScreen(doc, id, placement, origin, false); }
export function restoreDemoScreen(doc: Y.Doc, id: string, placement: DemoScreenPlacement, origin: object) { return restoreScreen(doc, id, placement, origin, false); }
/** Ordinary deletion adopts captured maps and retains repairable navigation. */
export function deleteDemoScreen(doc: Y.Doc, id: string, placement: DemoScreenPlacement, origin: object) { return hideScreen(doc, id, placement, origin, true); }
export function restoreDeletedDemoScreen(doc: Y.Doc, id: string, placement: DemoScreenPlacement, origin: object) { return restoreScreen(doc, id, placement, origin, true); }
