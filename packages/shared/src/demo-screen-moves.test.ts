import type {DemoOverlay} from "./draft-types";
function requireGuide(overlay:DemoOverlay){if(overlay.type!=="guide")throw Error("Expected captured Guide");return overlay;}
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft } from './index';
function captured() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', Array.from({ length: 2 }, (_, i) => ({ assetId: createId(), width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }))).state); return doc; }
test('terminal Next is retained structural data for repair rather than silently rewritten', () => {
    const doc = captured();
    try {
        const map = [...(doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!, order = map.get('screenOrder') as Y.Array<string>, id = order.get(0)!;
        order.delete(0, 1);
        order.push([id]);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        expect(draft.kind).toBe('demo');
        if (draft.kind !== 'demo')
            throw Error();
        expect(requireGuide(draft.chapters[0]!.screens[1]!.overlays[0]!).destination).toEqual({ type: 'next' });
    }
    finally {
        doc.destroy();
    }
});
import { createDemoChapter, moveDemoScreen, previewDemoScreenMove, demoNavigation, demoScreenMoveConsequences, canonicalDemoScreenMoveProposal, demoScreenPlacement, type DemoScreenMoveProposal, type DemoDraft } from './index';
function draft(doc: Y.Doc) { const d = decodeDraft(Y.encodeStateAsUpdate(doc)); if (d.kind !== 'demo')
    throw Error(); return d; }
function across(doc: Y.Doc) { const d = draft(doc), chapter = d.chapters[0]!, screen = chapter.screens[0]!; return { screenId: screen.id, from: demoScreenPlacement(d, screen.id), to: { chapterId: d.chapters[1]!.id, previousScreenId: null, nextScreenId: null } }; }
test('cross Chapter move preserves captured nested identity and omitted managed flag', () => {
    const doc = captured();
    try {
        const first = draft(doc).chapters[0]!.id, id = createId();
        createDemoChapter(doc, id, { title: 'Later' }, { previousChapterId: first, nextChapterId: null }, {});
        const before = draft(doc), move = across(doc), root = doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(move.screenId)!, overlayId = before.chapters[0]!.screens[0]!.overlays[0]!.id, overlay = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(overlayId)!;
        const parts = ['title', 'altText', 'overlayOrder'].map(k => screen.get(k)), guides = ['title', 'accessibleText', 'point', 'destination'].map(k => overlay.get(k));
        const projected = previewDemoScreenMove(before, move);
        expect(before.chapters[0]!.screens).toHaveLength(2);
        expect(projected.chapters[1]!.screens[0]).toEqual(before.chapters[0]!.screens[0]);
        projected.chapters[1]!.screens[0]!.title = 'Local copy';
        expect(before.chapters[0]!.screens[0]!.title).toBe('Next');
        moveDemoScreen(doc, move, {});
        expect(screen.has('deleted')).toBe(false);
        expect(parts.every((p, i) => screen.get(['title', 'altText', 'overlayOrder'][i]!) === p)).toBe(true);
        expect(guides.every((p, i) => overlay.get(['title', 'accessibleText', 'point', 'destination'][i]!) === p)).toBe(true);
        moveDemoScreen(doc, { screenId: move.screenId, from: move.to, to: move.from }, {});
        expect(draft(doc)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
test('precise same Chapter target-excluded gaps reject stale/self/noop before mutation', () => {
    const doc = captured();
    try {
        const before = draft(doc), chapter = before.chapters[0]!, id = chapter.screens[0]!.id, move = { screenId: id, from: demoScreenPlacement(before, id), to: { chapterId: chapter.id, previousScreenId: chapter.screens[1]!.id, nextScreenId: null } };
        for (const bad of [{ ...move, to: move.from }, { ...move, to: { ...move.to, previousScreenId: id } }, { ...move, to: { ...move.to, nextScreenId: createId() } }, { ...move, from: { ...move.from, nextScreenId: null } }, { ...move, to: { ...move.to, chapterId: createId() } }]) {
            const bytes = Y.encodeStateAsUpdate(doc);
            expect(() => moveDemoScreen(doc, bad, {})).toThrow();
            expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        }
        moveDemoScreen(doc, move, {});
        expect(draft(doc).chapters[0]!.screens.map(s => s.id)).toEqual([chapter.screens[1]!.id, id]);
    }
    finally {
        doc.destroy();
    }
});
test('navigation names terminal Next and missing first Chapter start without later fallback', () => {
    const doc = captured();
    try {
        const before = draft(doc), chapter = before.chapters[0]!, id = chapter.screens[0]!.id, move = { screenId: id, from: demoScreenPlacement(before, id), to: { chapterId: chapter.id, previousScreenId: chapter.screens[1]!.id, nextScreenId: null } };
        const consequences = demoScreenMoveConsequences(before, move), overlay = chapter.screens[0]!.overlays[0]!;
        expect(consequences.start).toEqual({ beforeScreenId: id, afterScreenId: chapter.screens[1]!.id });
        expect(consequences.nextChanges).toEqual([{ chapterId: chapter.id, screenId: id, overlayId: overlay.id, beforeScreenId: chapter.screens[1]!.id, afterScreenId: null }]);
        expect(consequences.after.issues).toEqual([{ type: 'terminal-next', chapterId: chapter.id, screenId: id, overlayId: overlay.id }]);
        const empty = createId();
        createDemoChapter(doc, empty, { title: 'Empty first' }, { previousChapterId: null, nextChapterId: chapter.id }, {});
        const nav = demoNavigation(draft(doc));
        expect(nav.startScreenId).toBeNull();
        expect(nav.issues).toEqual([{ type: 'missing-start', chapterId: empty, screenId: null, overlayId: null }, {type:'no-reachable-finish',chapterId:empty,screenId:null,overlayId:null}]);
        expect(nav.next[0]!.targetScreenId).toBe(chapter.screens[1]!.id);
    }
    finally {
        doc.destroy();
    }
});
test('strict move protocol binds original orientation and SHA without introducing title normalization', () => {
    const doc = captured();
    try {
        const d = draft(doc), chapter = d.chapters[0]!, id = chapter.screens[0]!.id, p: DemoScreenMoveProposal & {
            contentId: string;
        } = { contentId: createId(), generation: 1, action: 'move', screenId: id, from: demoScreenPlacement(d, id), to: { chapterId: chapter.id, previousScreenId: chapter.screens[1]!.id, nextScreenId: null }, screenDigest: 'a'.repeat(64), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(Object.keys(JSON.parse(canonicalDemoScreenMoveProposal(p)))).toHaveLength(10);
        for (const bad of [{ ...p, extra: true }, { ...p, screenDigest: 'bad' }, { ...p, expectedRevision: 0 }, { ...p, from: { ...p.from, extra: true } }, { ...p, to: p.from }, { ...p, to: { ...p.to, previousScreenId: id } }, { ...p, to: { ...p.to, chapterId: [chapter.id] } }, { ...p, action: 'undo', expectedRevision: null }])
            expect(() => canonicalDemoScreenMoveProposal(bad as typeof p)).toThrow();
        const inverse = { ...p, action: 'undo' as const, expectedRevision: null, sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID() };
        expect(JSON.parse(canonicalDemoScreenMoveProposal(inverse)).from).toEqual(p.from);
    }
    finally {
        doc.destroy();
    }
});
