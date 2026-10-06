import * as Y from 'yjs';
import { draftId, draftPosition, invalidDraft, materializeDraft } from './draft-validation';
export type DemoGuidePoint = {
    x: number;
    y: number;
};
/** Resolve only an active Guide; hidden Screen/Chapter units are immutable. */
export function getDraftGuidePoint(doc: Y.Doc, guideId: string): Y.Map<number> {
    const id = draftId(guideId), draft = materializeDraft(doc);
    if (draft.kind !== 'demo' || !draft.chapters.some(chapter => chapter.screens.some(screen => screen.overlays.some(guide => guide.type === 'guide' && guide.id === id))))
        return invalidDraft();
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    return overlays.get(id)!.get('point') as Y.Map<number>;
}
/** Change scalar coordinates in the retained map, never replace a native container. */
export function editDraftGuidePoint(doc: Y.Doc, guideId: string, value: DemoGuidePoint, origin: object): boolean {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 || Object.keys(value).some(key => key !== 'x' && key !== 'y') || !origin || typeof origin !== 'object')
        return invalidDraft();
    const x = draftPosition(value.x), y = draftPosition(value.y), point = getDraftGuidePoint(doc, guideId);
    const changeX = point.get('x') !== x, changeY = point.get('y') !== y;
    if (!changeX && !changeY)
        return false;
    doc.transact(() => { if (changeX)
        point.set('x', x); if (changeY)
        point.set('y', y); }, origin);
    return true;
}
