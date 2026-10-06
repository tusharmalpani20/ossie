import * as Y from 'yjs';
import { ApiError } from './core';
import { frozenNativeFieldSignature } from './collaboration-frozen-native-fields';
const invalid = () => new ApiError(422, 'This Draft update is invalid or changes unsupported structure.');

/** Model support does not authorize raw caption or geometry writes. Later native
 * prose admission must explicitly narrow this boundary while retaining ownership. */
export function assertFrozenDemoTextNotes(previous: { state: Uint8Array }, current: { state: Uint8Array }) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state); Y.applyUpdate(b, current.state);
        if (a.getMap('draft').get('kind') !== 'demo') return;
        const old = a.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>, next = b.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
        const before = [...old].filter(([, value]) => value.get('type') === 'text'), after = [...next].filter(([, value]) => value.get('type') === 'text');
        if (before.length !== after.length) throw invalid();
        for (const [id, value] of before) {
            const target = next.get(id);
            if (!target || target.get('type') !== 'text' || JSON.stringify(frozenNativeFieldSignature(value)) !== JSON.stringify(frozenNativeFieldSignature(target))) throw invalid();
        }
    } finally { a.destroy(); b.destroy(); }
}
