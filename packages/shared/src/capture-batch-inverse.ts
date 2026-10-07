import * as Y from 'yjs';
import { decodeDraft } from './draft';
import type { DraftBootstrap, DemoScreen } from './draft-types';
import { validateCaptureBatchSource, type CaptureBatchSource } from './capture-batch-source';
import { documentStepRecords } from './document-step-lifecycle';
import { assertDocumentBlockReleased } from './document-section-ownership';
import { demoScreenRecords, hiddenDemoChapterOwner } from './demo-screen-lifecycle';
import { DocumentMoveConflict } from './document-ordering';
import { invalidDraft } from './draft-validation';

function same(left: any, right: any): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && same(left[key], right[key]));
}
function next(screen: DemoScreen | undefined) {
  return screen?.overlays.some(o => (o.type === 'guide' || o.type === 'cta') && o.destination.type === 'next');
}

/** Scratch preparation only. The server separately verifies actor, causality and media. */
export function prepareCaptureBatchInverse(state: Uint8Array, raw: CaptureBatchSource,
  action: 'remove' | 'restore'): DraftBootstrap {
  if (action !== 'remove' && action !== 'restore') return invalidDraft();
  const batch = validateCaptureBatchSource(raw), before = decodeDraft(state);
  if (before.kind !== batch.kind) return invalidDraft();
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    const restoring = action === 'restore', root = doc.getMap('draft');
    const records = batch.kind === 'document'
      ? documentStepRecords(doc).map(record => ({ ...record, unit: record.step }))
      : demoScreenRecords(doc).map(record => ({ ...record, unit: record.screen }));
    const owned = batch.insertedIds.map((id, index) => {
      const record = records.find(record => record.id === id);
      if (!record || !record.managed || record.deleted !== restoring || !same(record.unit, batch.units[index]))
        throw new DocumentMoveConflict();
      if (restoring) {
        if (batch.kind === 'document') assertDocumentBlockReleased(doc, id);
        else if (hiddenDemoChapterOwner(doc, id)) throw new DocumentMoveConflict();
      }
      return record;
    });
    if (batch.kind === 'demo') {
      const guides = root.get('overlays') as Y.Map<Y.Map<unknown>>;
      batch.insertedGuideIds.forEach((id, index) => {
        const guide = guides.get(id);
        // Canonical projection also accepts old unowned Guides. This captured
        // batch must retain the exact managed ownership it received at insertion.
        if (!(guide instanceof Y.Map) || guide.get('screenId') !== batch.insertedIds[index]
          || guide.get('deleted') !== false) throw new DocumentMoveConflict();
      });
    }
    const parentId = batch.kind === 'document' ? batch.placement.sectionId : batch.placement.chapterId;
    const previousId = batch.kind === 'document' ? batch.placement.previousBlockId : batch.placement.previousScreenId;
    const nextId = batch.kind === 'document' ? batch.placement.nextBlockId : batch.placement.nextScreenId;
    const parent = before.kind === 'document'
      ? before.sections.find(parent => parent.id === parentId)
      : before.chapters.find(parent => parent.id === parentId);
    if (!parent) throw new DocumentMoveConflict();
    const visible = 'blocks' in parent ? parent.blocks : parent.screens, ids = visible.map(unit => unit.id);
    const index = restoring ? nextId === null ? ids.length : ids.indexOf(nextId) : ids.indexOf(batch.insertedIds[0]!);
    const width = restoring ? 0 : batch.insertedIds.length;
    if (index < 0 || (ids[index - 1] ?? null) !== previousId || (ids[index + width] ?? null) !== nextId
      || !restoring && !same(ids.slice(index, index + width), batch.insertedIds)) throw new DocumentMoveConflict();

    if (before.kind === 'demo') {
      const after = before.chapters.flatMap(chapter => chapter.id !== parentId ? chapter.screens : restoring
        ? [...chapter.screens.slice(0, index), ...owned.map(record => record.unit as DemoScreen), ...chapter.screens.slice(index)]
        : chapter.screens.filter(screen => !batch.insertedIds.includes(screen.id)));
      const last = after.at(-1);
      // Match insertion inverse navigation guards on the final state. Checking
      // Screens individually would reject the temporary Next inside a valid batch.
      if (next(last) && (!restoring || batch.insertedIds.includes(last!.id))) throw new DocumentMoveConflict();
    }
    const parents = root.get(batch.kind === 'document' ? 'sections' : 'chapters') as Y.Map<Y.Map<unknown>>;
    const units = root.get(batch.kind === 'document' ? 'blocks' : 'screens') as Y.Map<Y.Map<unknown>>;
    const order = parents.get(parentId)!.get(batch.kind === 'document' ? 'blockOrder' : 'screenOrder') as Y.Array<string>;
    const nativeIndex = restoring ? nextId === null ? order.length : order.toArray().indexOf(nextId) : order.toArray().indexOf(batch.insertedIds[0]!);
    if (nativeIndex < 0 || !restoring && !same(order.toArray().slice(nativeIndex, nativeIndex + width), batch.insertedIds))
      throw new DocumentMoveConflict();
    doc.transact(() => {
      batch.insertedIds.forEach(id => units.get(id)!.set('deleted', !restoring));
      if (restoring) order.insert(nativeIndex, batch.insertedIds);
      else order.delete(nativeIndex, batch.insertedIds.length);
    }, { captureBatchInverse: true });
    const prepared = Y.encodeStateAsUpdate(doc);
    return { state: prepared, canonical: decodeDraft(prepared) };
  } finally { doc.destroy(); }
}
