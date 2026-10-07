import {assertFrozenDemoCtas} from './collaboration-demo-cta-records';
import {assertFrozenDemoHighlights} from './collaboration-demo-highlight-records';
import {assertRawDemoTextNotes} from './collaboration-demo-text-note-records';
import {changedManagedDemoGuides} from './collaboration-demo-guide-causality';
import * as Y from 'yjs';
import type { DemoChapterRecord, DemoScreenRecord } from '@ossie/shared';
import { ApiError } from './core';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';
type Saved = {
    state: Uint8Array;
    screens: DemoScreenRecord[];
    chapters: DemoChapterRecord[];
};
const invalid = () => new ApiError(422, 'This Draft update is invalid or changes unsupported structure.');
function same(a: unknown, b: unknown) {
    if (!(a instanceof Y.AbstractType) || !(b instanceof Y.AbstractType))
        throw invalid();
    if (!a._item || !b._item || a._item.id.client !== b._item.id.client || a._item.id.clock !== b._item.id.clock)
        throw invalid();
}
function sameOrder(a: Y.Array<unknown>, b: Y.Array<unknown>) {
    same(a, b);
    if (a.length !== b.length)
        throw invalid();
    for (let i = 0; i < a.length; i++) {
        const x = Y.createRelativePositionFromTypeIndex(a, i).item, y = Y.createRelativePositionFromTypeIndex(b, i).item;
        if (!x || !y || x.client !== y.client || x.clock !== y.clock)
            throw invalid();
    }
}
/** Live Demo prose may change inside its original roots; ownership stays frozen. */
export function assertRawDemoRecords(previous: Saved, current: Saved) {
    assertFrozenDemoCtas(previous,current);
    assertFrozenDemoHighlights(previous,current);
    assertRawDemoTextNotes(previous,current);
    const changedGuides = new Set(changedManagedDemoGuides(previous, current));
    const oldChapters = new Map(previous.chapters.map(r=>[r.id,r]));
    if(oldChapters.size !== current.chapters.length)throw invalid();
    for(const after of current.chapters){
      const before=oldChapters.get(after.id);
      if(!before || before.managed!==after.managed || before.deleted!==after.deleted)throw invalid();
    }
    const hiddenChapters=new Set(previous.chapters.filter(r=>r.deleted).map(r=>r.id));
    if(hiddenChapters.size && changedManagedDemoChapters(previous,current).some(id=>hiddenChapters.has(id)))throw invalid();
    const old = new Map(previous.screens.map(r => [r.id, r])), next = new Map(current.screens.map(r => [r.id, r]));
    if (old.size !== next.size)
        throw invalid();
    for (const [id, before] of old) {
        const after = next.get(id);
        if (!after || before.managed !== after.managed || before.deleted !== after.deleted || before.deleted && JSON.stringify(before.screen) !== JSON.stringify(after.screen))
            throw invalid();
    }
    const hidden = new Set(previous.screens.filter(r => r.deleted).map(r => r.id));
    if (hidden.size && changedDemoScreens(previous, current).some(id => hidden.has(id)))
        throw invalid();
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const root = a.getMap('draft'), currentRoot = b.getMap('draft');
        if (root.get('kind') !== 'demo')
            return;
        sameOrder(root.get('chapterOrder') as Y.Array<unknown>, currentRoot.get('chapterOrder') as Y.Array<unknown>);
        for (const collection of ['chapters', 'screens', 'overlays']) {
            const records = root.get(collection) as Y.Map<Y.Map<unknown>>, after = currentRoot.get(collection) as Y.Map<Y.Map<unknown>>;
            same(records, after);
            if (records.size !== after.size)
                throw invalid();
            for (const [id, value] of records) {
                const target = after.get(id);
                if (!target)
                    throw invalid();
                same(value, target);
                if (collection === 'screens') {
                    const oldKind=value._map.get('cardKind'),newKind=target._map.get('cardKind');
                    // Optional kind ownership is frozen even after an equal-value
                    // write or an absent-field add/remove within one raw batch.
                    if(value.has('cardKind')!==target.has('cardKind')||value.get('cardKind')!==target.get('cardKind')||
                        oldKind?.id.client!==newKind?.id.client||oldKind?.id.clock!==newKind?.id.clock)throw invalid();
                    if(value.has('cardKind')){
                        const oldLifecycle=value._map.get('deleted')?.id,newLifecycle=target._map.get('deleted')?.id;
                        if(oldLifecycle?.client!==newLifecycle?.client||oldLifecycle?.clock!==newLifecycle?.clock)throw invalid();
                        const body=value.get('body'),nextBody=target.get('body');
                        if(!(body instanceof Y.XmlFragment)||body instanceof Y.XmlElement||!(nextBody instanceof Y.XmlFragment)||nextBody instanceof Y.XmlElement)throw invalid();
                        // Like Text Notes, prose may change inside its original
                        // root. The field Item also rejects an away/back root
                        // replacement even when its canonical body is equal.
                        same(body,nextBody);
                        const oldBody=value._map.get('body')?.id,newBody=target._map.get('body')?.id;
                        if(oldBody?.client!==newBody?.client||oldBody?.clock!==newBody?.clock)throw invalid();
                        if(hidden.has(id)&&JSON.stringify(frozenNativeFieldSignature(body))!==JSON.stringify(frozenNativeFieldSignature(nextBody)))throw invalid();
                    }
                    const oldItem = value._map.get('crop')?.id, newItem = target._map.get('crop')?.id;
                    // Canonical equality cannot authorize a crop ownership round trip.
                    if (value.has('crop') !== target.has('crop') || JSON.stringify(value.get('crop')) !== JSON.stringify(target.get('crop')) ||
                        oldItem?.client !== newItem?.client || oldItem?.clock !== newItem?.clock) throw invalid();
                }
                if (collection === 'overlays') {
                    for (const key of ['screenId','deleted']) {
                        const oldItem=value._map.get(key)?.id,newItem=target._map.get(key)?.id;
                        if(value.has(key)!==target.has(key)||value.get(key)!==target.get(key)||oldItem?.client!==newItem?.client||oldItem?.clock!==newItem?.clock)throw invalid();
                    }
                    if(value.get('deleted')===true && changedGuides.has(id))throw invalid();
                }
                for (const [field, content] of value) {
                    // Legacy adoption is trusted initial-load preparation, never a raw write.
                    if (collection === "overlays" && field === "body" && content === "" && target.get(field) !== "") throw invalid();
                    if (content instanceof Y.Array)
                        sameOrder(content, target.get(field) as Y.Array<unknown>);
                    else if (content instanceof Y.AbstractType)
                        same(content, target.get(field));
                }
            }
        }
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
