import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ulid } from 'ulid';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { prepareDemoCaptureInsertion } from './capture-draft-insertion';
import type { CaptureDraftInput, DemoDraft, DemoScreen } from './draft-types';
import type { DemoScreenPlacement } from './demo-screen-operations';
import { DraftValidationError } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { createDemoChapter, deleteDemoChapter } from './demo-chapter-lifecycle';
import { createDemoCardScreen } from './demo-screen-lifecycle';

const action = (instruction = 'Open workspace'): CaptureDraftInput => ({ assetId: ulid(), width: 800, height: 600,
  instruction, altText: 'Purple workspace', sourceUrl: 'https://example.test/workspace', click: { x: .25, y: .75 } });
function load(state: Uint8Array) { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; }
function demo(state: Uint8Array): DemoDraft { const draft = decodeDraft(state); if (draft.kind !== 'demo') throw Error('Expected Demo'); return draft; }
function guideDestination(screen: DemoScreen) {
  const guide = screen.overlays[0]; if (guide?.type !== 'guide') throw Error('Expected captured Guide'); return guide.destination;
}
function end(draft: DemoDraft, chapterIndex = 0): DemoScreenPlacement {
  const chapter = draft.chapters[chapterIndex]!;
  return { chapterId: chapter.id, previousScreenId: chapter.screens.at(-1)?.id ?? null, nextScreenId: null };
}
function appendChapter(doc: Y.Doc, title: string) {
  const before = demo(Y.encodeStateAsUpdate(doc)), id = ulid();
  createDemoChapter(doc, id, { title }, { previousChapterId: before.chapters.at(-1)!.id, nextChapterId: null }, {});
  return id;
}

test('middle insertion preserves native Screen/Guide containers and existing payloads while new Guides continue', () => {
  const base = buildCaptureDraft('demo', 'Existing Demo', 'Original summary', [action('Before'), action('After')]), doc = load(base.state);
  try {
    const root = doc.getMap('draft'), screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    const overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, before = demo(base.state), chapter = before.chapters[0]!;
    const first = chapter.screens[0]!, last = chapter.screens[1]!, screen = screens.get(first.id)!;
    const title = screen.get('title') as Y.Text, order = screen.get('overlayOrder') as Y.Array<string>;
    const guide = overlays.get(order.get(0))!, body = guide.get('body') as Y.Text;
    const destination = guide.get('destination') as Y.Map<unknown>;
    title.delete(0, title.length); title.insert(0, '  Existing native title Ω  ');
    body.insert(0, 'Existing Guide explanation');
    destination.set('type', 'url'); destination.set('url', 'https://example.test/retained');
    screen.set('crop', { x: .1, y: .1, width: .8, height: .8 });
    const cardId = ulid();
    createDemoCardScreen(doc, cardId, ulid(), { cardKind: 'finish', title: 'Existing rich Finish',
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Retained rich prose', marks: [{ type: 'bold' }] }] }] },
      action: { title: 'Finish', accessibleText: 'Finish existing Demo', style: 'primary', destination: { type: 'finish' } } }, end(demo(Y.encodeStateAsUpdate(doc))), {});
    const card = screens.get(cardId)!, richBody = card.get('body') as Y.XmlFragment;
    const state = Y.encodeStateAsUpdate(doc), vector = Y.encodeStateVector(doc), original = demo(state);
    const inputs = [action('Captured first'), action('Captured second')], inputSnapshot = structuredClone(inputs);
    const result = prepareDemoCaptureInsertion(state, inputs,
      { chapterId: chapter.id, previousScreenId: first.id, nextScreenId: last.id });
    expect(demo(state)).toEqual(original); expect(inputs).toEqual(inputSnapshot);
    expect(result.insertedIds).toHaveLength(2); expect(new Set(result.insertedIds).size).toBe(2);
    const after = demo(result.state), inserted = after.chapters[0]!.screens.slice(1, 3);
    expect(after.title).toBe(original.title); expect(after.summary).toBe(original.summary);
    expect(after.chapters[0]!.screens.map(value => value.id)).toEqual([first.id, ...result.insertedIds, last.id, cardId]);
    expect(after.chapters[0]!.screens.filter(value => !result.insertedIds.includes(value.id))).toEqual(original.chapters[0]!.screens);
    expect(inserted).toMatchObject(inputs.map(value => ({ title: value.instruction, assetId: value.assetId, altText: value.altText,
      width: value.width, height: value.height, fit: 'contain', overlays: [{ type: 'guide', title: value.instruction,
        accessibleText: value.instruction, point: value.click, destination: { type: 'next' } }] })));
    expect(new Set(inserted.flatMap(value => value.overlays.map(overlay => overlay.id))).size).toBe(2);
    expect(result.insertedGuideIds).toEqual(inserted.flatMap(value => value.overlays.map(overlay => overlay.id)));
    expect(result.insertedIds.some(id => original.chapters.flatMap(value => value.screens).some(screen => screen.id === id))).toBe(false);
    expect(result.canonical).toEqual(after);
    const prepared = load(result.state);
    try { Y.applyUpdate(doc, Y.encodeStateAsUpdate(prepared, vector)); } finally { prepared.destroy(); }
    expect(screens.get(first.id)).toBe(screen); expect(screen.get('title')).toBe(title); expect(screen.get('overlayOrder')).toBe(order);
    expect(overlays.get(order.get(0))).toBe(guide); expect(guide.get('body')).toBe(body); expect(guide.get('destination')).toBe(destination);
    expect(screens.get(cardId)).toBe(card); expect(card.get('body')).toBe(richBody);
    expect(demo(Y.encodeStateAsUpdate(doc))).toEqual(after);
  } finally { doc.destroy(); }
});

test('empty and global end gaps finish only the last newly captured Screen, preserving old Finish', () => {
  for (const base of [buildBlankDraft('demo', 'Empty Demo', ''), buildCaptureDraft('demo', 'Existing Demo', '', [action('Old Finish')])]) {
    const before = demo(base.state), result = prepareDemoCaptureInsertion(base.state, [action('  New first Ω  '), action('New last')], end(before));
    const after = demo(result.state), chapter = after.chapters[0]!;
    expect(chapter.id).toBe(before.chapters[0]!.id); expect(chapter.title).toBe(before.chapters[0]!.title);
    expect(chapter.screens.slice(0, before.chapters[0]!.screens.length)).toEqual(before.chapters[0]!.screens);
    expect(chapter.screens.slice(-2).map(guideDestination)).toEqual([{ type: 'next' }, { type: 'finish' }]);
    expect(chapter.screens.at(-2)!.title).toBe('New first Ω');
  }
});

test('end of Chapter and empty Chapter insertions continue to a later Screen across empty Chapters', () => {
  const base = buildCaptureDraft('demo', 'Global continuation', '', [action('First'), action('Later')]), doc = load(base.state);
  try {
    const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
    const firstId = demo(base.state).chapters[0]!.id, emptyId = appendChapter(doc, 'Empty between'), laterId = appendChapter(doc, 'Later Chapter');
    const firstOrder = chapters.get(firstId)!.get('screenOrder') as Y.Array<string>, laterOrder = chapters.get(laterId)!.get('screenOrder') as Y.Array<string>;
    const laterScreen = firstOrder.get(1); firstOrder.delete(1, 1); laterOrder.insert(0, [laterScreen]);
    const state = Y.encodeStateAsUpdate(doc), original = demo(state);
    for (const chapterIndex of [0, 1]) {
      const result = prepareDemoCaptureInsertion(state, [action('Continue globally')], end(original, chapterIndex)), after = demo(result.state);
      expect(guideDestination(after.chapters[chapterIndex]!.screens.at(-1)!)).toEqual({ type: 'next' });
      expect(after.chapters.map(chapter => ({ ...chapter, screens: chapter.screens.filter(value => !result.insertedIds.includes(value.id)) }))).toEqual(original.chapters);
      expect(after.chapters[1]!.id).toBe(emptyId); expect(after.chapters[2]!.screens[0]!.id).toBe(laterScreen);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(state);
    }
  } finally { doc.destroy(); }
});

test('stale adjacent, missing and hidden Chapter gaps reject without touching input bytes', () => {
  const base = buildCaptureDraft('demo', 'Existing', '', [action('Before'), action('After')]), before = demo(base.state), chapter = before.chapters[0]!;
  const gap = { chapterId: chapter.id, previousScreenId: chapter.screens[0]!.id, nextScreenId: chapter.screens[1]!.id };
  const peer = prepareDemoCaptureInsertion(base.state, [action('Peer')], gap), peerSnapshot = new Uint8Array(peer.state);
  expect(() => prepareDemoCaptureInsertion(peer.state, [action()], gap)).toThrow(DocumentMoveConflict);
  expect(peer.state).toEqual(peerSnapshot);
  for (const placement of [{ ...gap, chapterId: ulid() }, { ...end(before), previousScreenId: null }]) {
    const snapshot = new Uint8Array(base.state);
    expect(() => prepareDemoCaptureInsertion(base.state, [action()], placement)).toThrow(DocumentMoveConflict);
    expect(base.state).toEqual(snapshot);
  }
  const doc = load(base.state);
  try {
    const remaining = appendChapter(doc, 'Remaining');
    deleteDemoChapter(doc, chapter.id, { previousChapterId: null, nextChapterId: remaining }, {});
    const hidden = Y.encodeStateAsUpdate(doc), snapshot = new Uint8Array(hidden);
    expect(() => prepareDemoCaptureInsertion(hidden, [action()], gap)).toThrow(DocumentMoveConflict);
    expect(hidden).toEqual(snapshot); expect(Y.encodeStateAsUpdate(doc)).toEqual(hidden);
  } finally { doc.destroy(); }
});

test('retained hidden Screens count toward the aggregate 200 bound', () => {
  const base = buildCaptureDraft('demo', 'Retained full Demo', '', Array.from({ length: 200 }, () => action())), doc = load(base.state);
  try {
    const root = doc.getMap('draft'), chapter = demo(base.state).chapters[0]!;
    const order = (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(chapter.id)!.get('screenOrder') as Y.Array<string>;
    (root.get('screens') as Y.Map<Y.Map<unknown>>).get(order.get(0))!.set('deleted', true); order.delete(0, 1);
    const state = Y.encodeStateAsUpdate(doc), before = demo(state); expect(before.chapters[0]!.screens).toHaveLength(199);
    expect(() => prepareDemoCaptureInsertion(state, [action()], end(before))).toThrow(DraftValidationError);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(state);
  } finally { doc.destroy(); }
});

test('invalid batches and wrong Draft kinds never mutate the caller source', () => {
  const base = buildBlankDraft('demo', 'Existing', ''), placement = end(demo(base.state)), original = new Uint8Array(base.state);
  for (const inputs of [[], [{ ...action(), width: 0 }], [{ ...action(), click: { x: 2, y: 0 } }], [{ ...action(), annotations: [] }]]) {
    expect(() => prepareDemoCaptureInsertion(base.state, inputs, placement)).toThrow(DraftValidationError);
    expect(base.state).toEqual(original);
  }
  expect(() => prepareDemoCaptureInsertion(buildBlankDraft('document', 'Wrong kind', '').state, [action()], placement)).toThrow(DraftValidationError);
});
