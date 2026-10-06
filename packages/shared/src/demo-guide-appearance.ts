import * as Y from 'yjs';
import type { DemoGuideAppearance } from './draft-types';
import { draftId, invalidDraft, materializeDraft } from './draft-validation';
/** Only visible Guides are editable; retained hidden units remain immutable. */
export function getDraftGuideAppearanceMap(doc: Y.Doc, guideId: string): Y.Map<unknown> {
    const id = draftId(guideId), draft = materializeDraft(doc);
    if (draft.kind !== 'demo' || !draft.chapters.some(chapter => chapter.screens.some(screen => screen.overlays.some(guide => guide.type === 'guide' && guide.id === id)))) return invalidDraft();
    return (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
}
export function getDraftGuideAppearance(doc: Y.Doc, guideId: string): DemoGuideAppearance {
    const map = getDraftGuideAppearanceMap(doc, guideId);
    return { placement: (map.get('bubblePlacement') ?? 'auto') as DemoGuideAppearance['placement'], pointerVisible: map.get('pointerVisible') !== false };
}
/** Defaults stay absent to preserve existing canonical snapshots and digests. */
export function editDraftGuideAppearance(doc: Y.Doc, guideId: string, value: DemoGuideAppearance, origin: object): boolean {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 || Object.keys(value).some(key => key !== 'placement' && key !== 'pointerVisible') || !['auto', 'top', 'right', 'bottom', 'left'].includes(value.placement) || typeof value.pointerVisible !== 'boolean' || !origin || typeof origin !== 'object') return invalidDraft();
    const map = getDraftGuideAppearanceMap(doc, guideId), placement = map.get('bubblePlacement') ?? 'auto', pointerVisible = map.get('pointerVisible') !== false;
    if (placement === value.placement && pointerVisible === value.pointerVisible) return false;
    doc.transact(() => {
        if (placement !== value.placement) {
            if (value.placement === 'auto') map.delete('bubblePlacement');
            else map.set('bubblePlacement', value.placement);
        }
        if (pointerVisible !== value.pointerVisible) {
            if (value.pointerVisible) map.delete('pointerVisible');
            else map.set('pointerVisible', false);
        }
    }, origin);
    return true;
}
