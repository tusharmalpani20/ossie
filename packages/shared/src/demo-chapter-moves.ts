import * as Y from 'yjs';
import type { DemoDraft } from './draft-types';
import { materializeDraft, invalidDraft } from './draft-validation';
import { demoChapterPlacement } from './demo-chapter-lifecycle';
import { validateDemoChapterMove, type DemoChapterMove } from './demo-chapter-move-operations';
import { DocumentMoveConflict } from './document-ordering';
/** Fresh projection with exact source and target-excluded destination validation. */
export function previewDemoChapterMove(draft: DemoDraft, raw: DemoChapterMove): DemoDraft {
    const move = validateDemoChapterMove(raw);
    if (JSON.stringify(demoChapterPlacement(draft, move.chapterId)) !== JSON.stringify(move.from))
        throw new DocumentMoveConflict();
    const result = structuredClone(draft), index = result.chapters.findIndex(c => c.id === move.chapterId), chapter = result.chapters.splice(index, 1)[0]!;
    const ids = result.chapters.map(c => c.id), at = move.to.nextChapterId === null ? ids.length : ids.indexOf(move.to.nextChapterId);
    if (at < 0 || (ids[at - 1] ?? null) !== move.to.previousChapterId || (ids[at] ?? null) !== move.to.nextChapterId)
        throw new DocumentMoveConflict();
    result.chapters.splice(at, 0, chapter);
    return result;
}
/** Reorder only chapterOrder; current child membership and native titles remain intact. */
export function moveDemoChapter(doc: Y.Doc, raw: DemoChapterMove, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const move = validateDemoChapterMove(raw), result = previewDemoChapterMove(draft, move), chapter = draft.chapters.find(c => c.id === move.chapterId)!;
    const order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>, at = result.chapters.findIndex(c => c.id === move.chapterId);
    doc.transact(() => { order.delete(order.toArray().indexOf(move.chapterId), 1); order.insert(at, [move.chapterId]); }, origin);
    return { from: move.from, to: move.to, chapter };
}
