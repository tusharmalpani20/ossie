import * as Y from 'yjs';
import { ApiError } from './core';
import { frozenNativeFieldSignature } from './collaboration-frozen-native-fields';
const invalid = () => new ApiError(422, 'This Draft update is invalid or changes unsupported structure.');

function visible(doc: Y.Doc, id: string, note: Y.Map<unknown>) {
    const root = doc.getMap('draft'), screens = root.get('screens'), chapters = root.get('chapters'), order = root.get('chapterOrder'), screenId = note.get('screenId');
    if (note.get('deleted') !== false || typeof screenId !== 'string' || !(screens instanceof Y.Map) || !(chapters instanceof Y.Map) || !(order instanceof Y.Array)) return false;
    const screen = screens.get(screenId);
    if (!(screen instanceof Y.Map) || screen.get('id') !== screenId || screen.get('deleted') === true || !(screen.get('overlayOrder') instanceof Y.Array) || (screen.get('overlayOrder') as Y.Array<string>).toArray().filter(value => value === id).length !== 1) return false;
    return order.toArray().filter(chapterId => {
        const chapter = chapters.get(chapterId);
        return chapter instanceof Y.Map && chapter.get('deleted') !== true && chapter.get('screenOrder') instanceof Y.Array && (chapter.get('screenOrder') as Y.Array<string>).toArray().includes(screenId);
    }).length === 1;
}
/** Visible native prose may change within its original roots; hidden content,
 * geometry, identity, lifecycle and permanent ownership remain frozen. */
export function assertRawDemoTextNotes(previous: { state: Uint8Array }, current: { state: Uint8Array }) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state); Y.applyUpdate(b, current.state);
        if (a.getMap('draft').get('kind') !== 'demo') return;
        const old = a.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>, next = b.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
        const before = [...old].filter(([, value]) => value.get('type') === 'text'), after = [...next].filter(([, value]) => value.get('type') === 'text');
        if (before.length !== after.length) throw invalid();
        for (const [id, value] of before) {
            const target = next.get(id);
            if (!target || target.get('type') !== 'text') throw invalid();
            const beforeVisible = visible(a, id, value), afterVisible = visible(b, id, target);
            if (JSON.stringify(frozenNativeFieldSignature(value, beforeVisible ? ['title'] : [], beforeVisible ? ['body'] : [])) !== JSON.stringify(frozenNativeFieldSignature(target, afterVisible ? ['title'] : [], afterVisible ? ['body'] : []))) throw invalid();
        }
    } finally { a.destroy(); b.destroy(); }
}
