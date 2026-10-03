import * as Y from 'yjs';
import type { DemoChapter, DemoChapterInput, DemoDraft } from './draft-types';
import { draftId, invalidDraft, materializeDraft, materializeDemoChapter, validateDemoChapterInput, DRAFT_MAX_ACTIONS } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { validateDemoChapterPlacement, type DemoChapterPlacement } from './demo-chapter-operations';
export type DemoChapterRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    chapter: DemoChapter;
};
export function initialDemoChapter(id: string, input: DemoChapterInput): DemoChapter {
    return { id: draftId(id), title: validateDemoChapterInput(input).title, screens: [] };
}
export function canonicalInitialDemoChapter(id: string, input: DemoChapterInput): string {
    return JSON.stringify(initialDemoChapter(id, input));
}
/** Full retained Chapter units; including ordered hidden Screen units. */
export function demoChapterRecords(doc: Y.Doc): DemoChapterRecord[] {
    if (materializeDraft(doc).kind !== 'demo')
        return [];
    const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
    return [...chapters].map(([id, map]) => ({ id, managed: map.has('deleted'), deleted: map.get('deleted') === true, chapter: materializeDemoChapter(id, map, root.get('screens') as Y.Map<unknown>, root.get('overlays') as Y.Map<unknown>) })).sort((a, b) => a.id.localeCompare(b.id));
}
export function demoChapterPlacement(draft: DemoDraft, id: string): DemoChapterPlacement {
    const index = draft.chapters.findIndex(c => c.id === draftId(id));
    if (index < 0)
        throw new DocumentMoveConflict();
    return { previousChapterId: draft.chapters[index - 1]?.id ?? null, nextChapterId: draft.chapters[index + 1]?.id ?? null };
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const root = doc.getMap('draft');
    return { draft, root, chapters: root.get('chapters') as Y.Map<Y.Map<unknown>>, order: root.get('chapterOrder') as Y.Array<string> };
}
function gap(draft: DemoDraft, raw: DemoChapterPlacement) {
    const placement = validateDemoChapterPlacement(raw), ids = draft.chapters.map(c => c.id);
    const index = placement.nextChapterId === null ? ids.length : ids.indexOf(placement.nextChapterId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousChapterId || (ids[index] ?? null) !== placement.nextChapterId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
export function createDemoChapter(doc: Y.Doc, id: string, input: DemoChapterInput, raw: DemoChapterPlacement, origin: object) {
    const chapter = initialDemoChapter(id, input), { draft, root, chapters, order } = state(doc, origin);
    if (chapters.has(id) || (root.get('screens') as Y.Map<unknown>).has(id) || (root.get('overlays') as Y.Map<unknown>).has(id) || chapters.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw);
    doc.transact(() => { chapters.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text(chapter.title)], ['screenOrder', new Y.Array<string>()], ['deleted', false]])); order.insert(index, [id]); }, origin);
    return { placement, chapter };
}
export function removeDemoChapter(doc: Y.Doc, id: string, raw: DemoChapterPlacement, origin: object) {
    const { draft, chapters, order } = state(doc, origin), placement = validateDemoChapterPlacement(raw), map = chapters.get(draftId(id));
    const chapter = draft.chapters.find(c => c.id === id);
    if (!map || map.get('deleted') !== false || !chapter || chapter.screens.length || draft.chapters.length <= 1 || JSON.stringify(demoChapterPlacement(draft, id)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    doc.transact(() => { order.delete(order.toArray().indexOf(id), 1); map.set('deleted', true); }, origin);
    return { placement, chapter };
}
export function restoreDemoChapter(doc: Y.Doc, id: string, raw: DemoChapterPlacement, origin: object) {
    const { draft, chapters, order } = state(doc, origin), map = chapters.get(draftId(id));
    if (!map || map.get('deleted') !== true)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), chapter = demoChapterRecords(doc).find(c => c.id === id)!.chapter;
    if (chapter.screens.length)
        throw new DocumentMoveConflict();
    doc.transact(() => { map.set('deleted', false); order.insert(index, [id]); }, origin);
    return { placement, chapter };
}
/** Ordinary deletion retains the exact child order and adopts captured records. */
export function deleteDemoChapter(doc: Y.Doc, id: string, raw: DemoChapterPlacement, origin: object) {
    const { draft, root, chapters, order } = state(doc, origin), placement = validateDemoChapterPlacement(raw), map = chapters.get(draftId(id));
    const chapter = draft.chapters.find(c => c.id === id);
    if (!map || !chapter || map.get('deleted') === true || draft.chapters.length <= 1 || JSON.stringify(demoChapterPlacement(draft, id)) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    doc.transact(() => { order.delete(order.toArray().indexOf(id), 1); map.set('deleted', true); for (const child of chapter.screens)
        screens.get(child.id)!.set('deleted', true); }, origin);
    return { placement, chapter };
}
export function restoreDeletedDemoChapter(doc: Y.Doc, id: string, raw: DemoChapterPlacement, origin: object) {
    const { draft, root, chapters, order } = state(doc, origin), map = chapters.get(draftId(id));
    if (!map || map.get('deleted') !== true)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), chapter = demoChapterRecords(doc).find(c => c.id === id)!.chapter;
    const screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    doc.transact(() => { map.set('deleted', false); for (const child of chapter.screens)
        screens.get(child.id)!.set('deleted', false); order.insert(index, [id]); }, origin);
    return { placement, chapter };
}
