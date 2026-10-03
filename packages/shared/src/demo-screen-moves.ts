import * as Y from 'yjs';
import type { DemoDraft } from './draft-types';
import { materializeDraft, invalidDraft } from './draft-validation';
import { demoScreenPlacement } from './demo-screen-lifecycle';
import { validateDemoScreenMove, type DemoScreenMove } from './demo-screen-move-operations';
import { DocumentMoveConflict } from './document-ordering';
/** A fresh complete projection: excluded-target gaps are validated before any native mutation. */
export function previewDemoScreenMove(draft: DemoDraft, raw: DemoScreenMove): DemoDraft {
    const move = validateDemoScreenMove(raw);
    if (JSON.stringify(demoScreenPlacement(draft, move.screenId)) !== JSON.stringify(move.from))
        throw new DocumentMoveConflict();
    const result = structuredClone(draft), source = result.chapters.find(c => c.id === move.from.chapterId)!, index = source.screens.findIndex(s => s.id === move.screenId), screen = source.screens.splice(index, 1)[0]!;
    const destination = result.chapters.find(c => c.id === move.to.chapterId);
    if (!destination)
        throw new DocumentMoveConflict();
    const ids = destination.screens.map(s => s.id), at = move.to.nextScreenId === null ? ids.length : ids.indexOf(move.to.nextScreenId);
    if (at < 0 || (ids[at - 1] ?? null) !== move.to.previousScreenId || (ids[at] ?? null) !== move.to.nextScreenId)
        throw new DocumentMoveConflict();
    destination.screens.splice(at, 0, screen);
    return result;
}
export function moveDemoScreen(doc: Y.Doc, raw: DemoScreenMove, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const move = validateDemoScreenMove(raw), result = previewDemoScreenMove(draft, move), screen = draft.chapters.flatMap(c => c.screens).find(s => s.id === move.screenId)!;
    const chapters = doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
    const from = chapters.get(move.from.chapterId)!.get('screenOrder') as Y.Array<string>, to = chapters.get(move.to.chapterId)!.get('screenOrder') as Y.Array<string>;
    const index = result.chapters.find(c => c.id === move.to.chapterId)!.screens.findIndex(s => s.id === move.screenId);
    doc.transact(() => { from.delete(from.toArray().indexOf(move.screenId), 1); to.insert(index, [move.screenId]); }, origin);
    return { from: move.from, to: move.to, screen };
}
