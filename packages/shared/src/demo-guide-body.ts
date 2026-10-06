import * as Y from 'yjs';
import { invalidDraft, materializeDraft } from './draft-validation';
/** Trusted storage preparation only. Raw updates cannot adopt body containers. */
export function prepareDemoGuideBodies(doc: Y.Doc): boolean {
    const before = materializeDraft(doc);
    if (before.kind !== 'demo')
        return false;
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    const pending = [...overlays.values()].filter(guide => guide.get('type') === 'guide' && guide.get('body') === '');
    if (!pending.length)
        return false;
    doc.transact(() => { for (const guide of pending)
        guide.set('body', new Y.Text()); }, {});
    if (JSON.stringify(materializeDraft(doc)) !== JSON.stringify(before))
        return invalidDraft();
    return true;
}
