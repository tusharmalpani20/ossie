import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ulid } from 'ulid';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { prepareDocumentCaptureInsertion, prepareDemoCaptureInsertion } from './capture-draft-insertion';
import { prepareCaptureBatchInverse } from './capture-batch-inverse';
import { validateCaptureBatchSource, type CaptureBatchSource } from './capture-batch-source';
import type { CaptureDraftInput, DraftKind } from './draft-types';
import { createDocumentSection, removeDocumentSection } from './document-section-lifecycle';
import { createDemoChapter, deleteDemoChapter } from './demo-chapter-lifecycle';

const action = (instruction: string): CaptureDraftInput => ({ assetId: ulid(), width: 800, height: 600,
  instruction, altText: 'Captured settings', sourceUrl: 'https://example.test/settings', click: { x: .2, y: .4 } });
function load(state: Uint8Array) { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; }
function maps(doc: Y.Doc, key: string) { return doc.getMap('draft').get(key) as Y.Map<Y.Map<unknown>>; }
function order(doc: Y.Doc, kind: DraftKind, parentId: string) {
  return maps(doc, kind === 'document' ? 'sections' : 'chapters').get(parentId)!
    .get(kind === 'document' ? 'blockOrder' : 'screenOrder') as Y.Array<string>;
}
function parentId(batch: CaptureBatchSource) { return batch.kind === 'document' ? batch.placement.sectionId : batch.placement.chapterId; }
function fixture(kind: DraftKind, position: 'middle' | 'end' | 'empty' = 'middle') {
  const base = position === 'empty' ? buildBlankDraft(kind, 'Original', 'Retained summary')
    : buildCaptureDraft(kind, 'Original', 'Retained summary', position === 'middle' ? [action('Before'), action('After'), action('Last')] : [action('Before'), action('After')]);
  const draft = decodeDraft(base.state), common = { actorId: ulid(), contentId: ulid(), captureSessionId: ulid(),
    operationId: crypto.randomUUID(), generation: 1, revision: 2 };
  const actions = [action('New first'), action('New second')];
  if (draft.kind === 'document') {
    actions[0]!.annotations = [{ id: ulid(), type: 'highlight', x: .1, y: .1, width: .3, height: .2, label: 'Retained mark' }];
    const section = draft.sections[0]!, placement = { sectionId: section.id,
      previousBlockId: position === 'middle' ? section.blocks[0]!.id : section.blocks.at(-1)?.id ?? null,
      nextBlockId: position === 'middle' ? section.blocks[1]!.id : null };
    const inserted = prepareDocumentCaptureInsertion(base.state, actions, placement);
    if (inserted.canonical.kind !== 'document') throw Error('Document expected');
    const batch = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds, insertedGuideIds: [],
      units: inserted.canonical.sections[0]!.blocks.filter(unit => inserted.insertedIds.includes(unit.id)),
      anchors: inserted.insertedIds.map(id => ({ id, sequence: '2', screenshotSequence: '1' })) });
    return { base, inserted, batch };
  }
  const chapter = draft.chapters[0]!, placement = { chapterId: chapter.id,
    previousScreenId: position === 'middle' ? chapter.screens[0]!.id : chapter.screens.at(-1)?.id ?? null,
    nextScreenId: position === 'middle' ? chapter.screens[1]!.id : null };
  const inserted = prepareDemoCaptureInsertion(base.state, actions, placement);
  if (inserted.canonical.kind !== 'demo') throw Error('Demo expected');
  const batch = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds,
    insertedGuideIds: inserted.insertedGuideIds,
    units: inserted.canonical.chapters[0]!.screens.filter(unit => inserted.insertedIds.includes(unit.id)),
    anchors: inserted.insertedIds.map(id => ({ id, sequence: '2' })) });
  return { base, inserted, batch };
}
function merge(doc: Y.Doc, state: Uint8Array) {
  const prepared = load(state);
  try { Y.applyUpdate(doc, Y.encodeStateAsUpdate(prepared, Y.encodeStateVector(doc))); }
  finally { prepared.destroy(); }
}
function rejectsUnchanged(state: Uint8Array, batch: CaptureBatchSource, action: 'remove' | 'restore') {
  const bytes = new Uint8Array(state), receipt = structuredClone(batch);
  expect(() => prepareCaptureBatchInverse(state, batch, action)).toThrow();
  expect(state).toEqual(bytes); expect(batch).toEqual(receipt);
}
function mutate(state: Uint8Array, callback: (doc: Y.Doc) => void) {
  const doc = load(state);
  try { doc.transact(() => callback(doc)); return Y.encodeStateAsUpdate(doc); }
  finally { doc.destroy(); }
}

for (const kind of ['document', 'demo'] as const) {
  test(`${kind}: middle, end and empty batch Undo/Redo preserves original units and every native identity`, () => {
    for (const position of ['middle', 'end', 'empty'] as const) {
      const { base, inserted, batch } = fixture(kind, position), originalBytes = new Uint8Array(inserted.state);
      const receipt = structuredClone(batch), doc = load(inserted.state);
      try {
        const units = maps(doc, kind === 'document' ? 'blocks' : 'screens'), retainedMaps = [...units];
        const retainedChildren = retainedMaps.map(([id, map]) => ({ id, title: map.get('title'), body: map.get('body'),
          annotations: map.get('annotations'), overlayOrder: map.get('overlayOrder') }));
        const guides = kind === 'demo' ? maps(doc, 'overlays') : null;
        const retainedGuides = guides ? [...guides].map(([id, map]) => ({ id, map, title: map.get('title'),
          body: map.get('body'), destination: map.get('destination') })) : [];
        const parentOrder = order(doc, kind, parentId(batch));
        const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
        expect(removed.canonical).toEqual(base.canonical);
        expect(inserted.state).toEqual(originalBytes); expect(batch).toEqual(receipt);
        merge(doc, removed.state);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(base.canonical);
        expect(order(doc, kind, parentId(batch))).toBe(parentOrder);
        for (const id of batch.insertedIds) expect(units.get(id)!.get('deleted')).toBe(true);
        rejectsUnchanged(removed.state, batch, 'remove');
        const restored = prepareCaptureBatchInverse(removed.state, batch, 'restore');
        expect(restored.canonical).toEqual(inserted.canonical);
        merge(doc, restored.state);
        expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toEqual(inserted.canonical);
        for (const [id, map] of retainedMaps) expect(units.get(id)).toBe(map);
        for (const item of retainedChildren) {
          expect(units.get(item.id)!.get('title')).toBe(item.title);
          expect(units.get(item.id)!.get('body')).toBe(item.body);
          expect(units.get(item.id)!.get('annotations')).toBe(item.annotations);
          expect(units.get(item.id)!.get('overlayOrder')).toBe(item.overlayOrder);
        }
        for (const item of retainedGuides) {
          expect(guides!.get(item.id)).toBe(item.map); expect(item.map.get('title')).toBe(item.title);
          expect(item.map.get('body')).toBe(item.body); expect(item.map.get('destination')).toBe(item.destination);
        }
        for (const id of batch.insertedIds) expect(units.get(id)!.get('deleted')).toBe(false);
        rejectsUnchanged(restored.state, batch, 'restore');
      } finally { doc.destroy(); }
    }
  });

  test(`${kind}: moved or split batches and changed surrounding gap are refused as a whole`, () => {
    const { inserted, batch } = fixture(kind), id = parentId(batch);
    const states = [
      mutate(inserted.state, doc => { const list = order(doc, kind, id), values = list.toArray();
        list.delete(0, list.length); list.insert(0, [values[0]!, values[2]!, values[1]!, ...values.slice(3)]); }),
      mutate(inserted.state, doc => { const list = order(doc, kind, id), values = list.toArray();
        list.delete(0, list.length); list.insert(0, [values[0]!, values[1]!, values[3]!, values[2]!, ...values.slice(4)]); }),
      mutate(inserted.state, doc => { const list = order(doc, kind, id), values = list.toArray();
        list.delete(0, list.length); list.insert(0, [values[3]!, values[1]!, values[2]!, values[0]!, ...values.slice(4)]); }),
    ];
    // A peer at the original gap is equally consequential during Redo.
    const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
    const peer = batch.kind === 'document'
      ? prepareDocumentCaptureInsertion(removed.state, [action('Peer')], batch.placement)
      : prepareDemoCaptureInsertion(removed.state, [action('Peer')], batch.placement);
    for (const state of states) { expect(decodeDraft(state).kind).toBe(kind); rejectsUnchanged(state, batch, 'remove'); }
    rejectsUnchanged(peer.state, batch, 'restore');
  });

  test(`${kind}: a changed unit or partially hidden batch cannot remove or restore its peers`, () => {
    const { inserted, batch } = fixture(kind), key = kind === 'document' ? 'blocks' : 'screens';
    const changed = mutate(inserted.state, doc => { const text = maps(doc, key).get(batch.insertedIds[1]!)!.get('title') as Y.Text;
      text.insert(0, 'Peer '); });
    rejectsUnchanged(changed, batch, 'remove');
    const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
    const changedHidden = mutate(removed.state, doc => { const text = maps(doc, key).get(batch.insertedIds[1]!)!.get('title') as Y.Text;
      text.insert(0, 'Peer '); });
    rejectsUnchanged(changedHidden, batch, 'restore');
    const mixed = mutate(inserted.state, doc => { const list = order(doc, kind, parentId(batch));
      list.delete(list.toArray().indexOf(batch.insertedIds[0]!), 1); maps(doc, key).get(batch.insertedIds[0]!)!.set('deleted', true); });
    rejectsUnchanged(mixed, batch, 'remove'); rejectsUnchanged(mixed, batch, 'restore');
    const unmanaged = mutate(inserted.state, doc => { maps(doc, key).get(batch.insertedIds[1]!)!.delete('deleted'); });
    rejectsUnchanged(unmanaged, batch, 'remove');
  });

  test(`${kind}: missing units, corrupt receipt and a parent deletion never become batch ownership`, () => {
    const { inserted, batch } = fixture(kind), key = kind === 'document' ? 'blocks' : 'screens';
    const missing = mutate(inserted.state, doc => { const list = order(doc, kind, parentId(batch));
      list.delete(list.toArray().indexOf(batch.insertedIds[0]!), 1); maps(doc, key).delete(batch.insertedIds[0]!); });
    rejectsUnchanged(missing, batch, 'remove');
    const malformed = structuredClone(batch); malformed.anchors[0]!.sequence = '0';
    rejectsUnchanged(inserted.state, malformed, 'remove');
    const hidden = mutate(inserted.state, doc => {
      const secondId = ulid(), firstId = parentId(batch);
      if (kind === 'document') {
        createDocumentSection(doc, secondId, 'Remaining', { previousSectionId: firstId, nextSectionId: null }, {});
        removeDocumentSection(doc, firstId, { previousSectionId: null, nextSectionId: secondId }, {});
      } else {
        createDemoChapter(doc, secondId, { title: 'Remaining' }, { previousChapterId: firstId, nextChapterId: null }, {});
        deleteDemoChapter(doc, firstId, { previousChapterId: null, nextChapterId: secondId }, {});
      }
    });
    rejectsUnchanged(hidden, batch, 'remove'); rejectsUnchanged(hidden, batch, 'restore');
    const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
    // Hidden records may belong to a retained peer-deleted parent. Payload and
    // deletion flags alone cannot authorize pulling them out of that parent.
    const ownedElsewhere = mutate(removed.state, doc => {
      const firstId = parentId(batch), secondId = ulid();
      if (kind === 'document') createDocumentSection(doc, secondId, 'Peer retained parent',
        { previousSectionId: firstId, nextSectionId: null }, {});
      else createDemoChapter(doc, secondId, { title: 'Peer retained parent' },
        { previousChapterId: firstId, nextChapterId: null }, {});
      order(doc, kind, secondId).insert(0, batch.insertedIds);
      maps(doc, kind === 'document' ? 'sections' : 'chapters').get(secondId)!.set('deleted', true);
      const parents = doc.getMap('draft').get(kind === 'document' ? 'sectionOrder' : 'chapterOrder') as Y.Array<string>;
      parents.delete(parents.toArray().indexOf(secondId), 1);
    });
    expect(decodeDraft(ownedElsewhere)).toEqual(removed.canonical);
    rejectsUnchanged(ownedElsewhere, batch, 'restore');
  });
}

test('Demo: removing two new terminal Screens validates the whole result and preserves original Finish', () => {
  const { base, inserted, batch } = fixture('demo', 'end');
  const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
  expect(removed.canonical).toEqual(base.canonical);
  if (removed.canonical.kind !== 'demo') throw Error('Demo expected');
  expect(removed.canonical.chapters[0]!.screens.at(-1)!.overlays[0]).toMatchObject({ destination: { type: 'finish' } });
  expect(prepareCaptureBatchInverse(removed.state, batch, 'restore').canonical).toEqual(inserted.canonical);
});

test('Demo: null local next neighbor continues across Chapters, but Redo refuses an orphaned terminal Next', () => {
  const base = buildCaptureDraft('demo', 'Across Chapters', '', [action('First'), action('Later')]), doc = load(base.state);
  try {
    if (base.canonical.kind !== 'demo') throw Error('Demo expected');
    const first = base.canonical.chapters[0]!, laterId = ulid();
    createDemoChapter(doc, laterId, { title: 'Later Chapter' }, { previousChapterId: first.id, nextChapterId: null }, {});
    const firstOrder = order(doc, 'demo', first.id), laterOrder = order(doc, 'demo', laterId), laterScreen = firstOrder.get(1);
    firstOrder.delete(1, 1); laterOrder.insert(0, [laterScreen]);
    // The original preceding Guide remains Finish so deleting the later Chapter
    // does not itself introduce the orphaned Next that this test attributes to Redo.
    const firstScreen = maps(doc, 'screens').get(firstOrder.get(0))!;
    const guideId = (firstScreen.get('overlayOrder') as Y.Array<string>).get(0);
    (maps(doc, 'overlays').get(guideId)!.get('destination') as Y.Map<unknown>).set('type', 'finish');
    const state = Y.encodeStateAsUpdate(doc), placement = { chapterId: first.id, previousScreenId: firstOrder.get(0), nextScreenId: null };
    const inserted = prepareDemoCaptureInsertion(state, [action('New first'), action('New second')], placement);
    if (inserted.canonical.kind !== 'demo') throw Error('Demo expected');
    const batch = validateCaptureBatchSource({ actorId: ulid(), contentId: ulid(), captureSessionId: ulid(), operationId: crypto.randomUUID(),
      generation: 1, revision: 2, kind: 'demo', placement, insertedIds: inserted.insertedIds, insertedGuideIds: inserted.insertedGuideIds,
      units: inserted.canonical.chapters[0]!.screens.slice(-2), anchors: inserted.insertedIds.map(id => ({ id, sequence: '1' })) });
    expect(batch.units.at(-1)).toMatchObject({ overlays: [{ destination: { type: 'next' } }] });
    const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
    expect(prepareCaptureBatchInverse(removed.state, batch, 'restore').canonical).toEqual(inserted.canonical);
    const terminal = mutate(removed.state, scratch => {
      deleteDemoChapter(scratch, laterId, { previousChapterId: first.id, nextChapterId: null }, {});
    });
    rejectsUnchanged(terminal, batch, 'restore');
  } finally { doc.destroy(); }
});

test('Demo: retained captured Guides keep managed ownership while unrelated legacy Guides remain allowed', () => {
  const { inserted, batch } = fixture('demo', 'end');
  const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
  for (const [state, action] of [[inserted.state, 'remove'], [removed.state, 'restore']] as const) {
    const unmanaged = mutate(state, doc => {
      const guide = maps(doc, 'overlays').get(batch.insertedGuideIds[0]!)!;
      guide.delete('screenId'); guide.delete('deleted');
    });
    // Legacy Guide grammar is valid, so this rejection must belong to the
    // retained captured receipt boundary rather than generic Draft decoding.
    expect(decodeDraft(unmanaged).kind).toBe('demo');
    rejectsUnchanged(unmanaged, batch, action);
  }
  const legacyOriginal = mutate(inserted.state, doc => {
    const originalId = order(doc, 'demo', parentId(batch)).get(0);
    const guideId = (maps(doc, 'screens').get(originalId)!.get('overlayOrder') as Y.Array<string>).get(0);
    const guide = maps(doc, 'overlays').get(guideId)!;
    guide.delete('screenId'); guide.delete('deleted');
  });
  const allowed = prepareCaptureBatchInverse(legacyOriginal, batch, 'remove');
  expect(prepareCaptureBatchInverse(allowed.state, batch, 'restore').canonical).toEqual(inserted.canonical);
});
