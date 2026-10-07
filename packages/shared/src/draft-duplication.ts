import * as Y from 'yjs';
import { ulid } from 'ulid';
import type { DraftBootstrap } from './draft-types';
import { DRAFT_MAX_STATE_BYTES, draftId, draftString, invalidDraft, materializeDraft } from './draft-validation';
import { cloneNativeValue } from './native-value-clone';

/** Fresh initial Draft only: retained units, Yjs history and semantic receipts stay with the source. */
export function buildDuplicateDraft(source: Uint8Array, newTitle: string, allocateId: () => string = ulid): DraftBootstrap {
  if (!(source instanceof Uint8Array) || !source.byteLength || source.byteLength > DRAFT_MAX_STATE_BYTES || typeof allocateId !== 'function') return invalidDraft();
  const title = draftString(newTitle, 1, 255).trim();
  if (!title) return invalidDraft();
  const original = new Y.Doc(), copy = new Y.Doc();
  try {
    try { Y.applyUpdate(original, source); } catch { return invalidDraft(); }
    // A visible valid projection is not a complete source if Yjs is retaining
    // unresolved structures/delete dependencies outside its materialized fields.
    if (original.store.pendingStructs || original.store.pendingDs) return invalidDraft();
    // Includes every retained hidden record, not just the visible projection.
    const draft = materializeDraft(original), root = original.getMap('draft'), target = copy.getMap('draft');
    const records = (key: string) => root.get(key) as Y.Map<Y.Map<unknown>>;
    const reserved = new Set<string>();
    for (const key of draft.kind === 'document' ? ['sections', 'blocks'] : ['chapters', 'screens', 'overlays']) {
      for (const [id, record] of records(key)) {
        reserved.add(id);
        if (record.has('assetId') && record.get('assetId') !== null) reserved.add(record.get('assetId') as string);
        if (record.has('annotations')) for (const mark of (record.get('annotations') as Y.Array<{ id: string }>).toArray()) reserved.add(mark.id);
        if (record.has('destination')) {
          const destination = record.get('destination') as Y.Map<unknown>;
          for (const field of ['screenId', 'chapterId']) if (destination.has(field)) reserved.add(destination.get(field) as string);
        }
      }
    }
    const fresh = () => {
      const id = draftId(allocateId());
      if (reserved.has(id)) return invalidDraft();
      reserved.add(id); return id;
    };
    const identities = new Map<string, string>();
    const copiedScreens = new Set<string>(), copiedChapters = new Set<string>();
    const assign = (id: string) => { identities.set(id, fresh()); };
    if (draft.kind === 'document') {
      for (const section of draft.sections) { assign(section.id); for (const block of section.blocks) assign(block.id); }
    } else {
      for (const chapter of draft.chapters) {
        assign(chapter.id); copiedChapters.add(chapter.id);
        for (const screen of chapter.screens) { assign(screen.id); copiedScreens.add(screen.id); for (const guide of screen.overlays) assign(guide.id); }
      }
    }
    const mapped = (id: string) => identities.get(id)!;
    const order = (ids: string[]) => { const value = new Y.Array<string>(); value.insert(0, ids); return value; };
    const recordCopy = (record: Y.Map<unknown>, id: string, overrides: Record<string, unknown> = {}, omit: string[] = []) =>
      new Y.Map([...record.entries()].filter(([key]) => (key !== 'deleted' || Object.hasOwn(overrides, 'deleted')) && !omit.includes(key)).map(([key, value]): [string, unknown] =>
        [key, key === 'id' ? id : Object.hasOwn(overrides, key) ? overrides[key] : cloneNativeValue(value)]));
    for (const field of draft.kind === 'document' ? ['schemaVersion', 'kind', 'summary', 'cover', 'locale', 'icon', 'tags'] : ['schemaVersion', 'kind', 'summary', 'cover'])
      target.set(field, cloneNativeValue(root.get(field)));
    target.set('title', new Y.Text(title));
    if (draft.kind === 'document') {
      const sections = new Y.Map<Y.Map<unknown>>(), blocks = new Y.Map<Y.Map<unknown>>();
      target.set('sections', sections); target.set('blocks', blocks);
      target.set('sectionOrder', order(draft.sections.map(section => mapped(section.id))));
      for (const section of draft.sections) {
        sections.set(mapped(section.id), recordCopy(records('sections').get(section.id)!, mapped(section.id), { blockOrder: order(section.blocks.map(block => mapped(block.id))) }));
        for (const block of section.blocks) {
          const overrides: Record<string, unknown> = {};
          if (block.type === 'step') {
            const marks = new Y.Array();
            marks.insert(0, block.annotations.map(mark => ({ ...structuredClone(mark), id: fresh() })));
            overrides.annotations = marks;
          }
          blocks.set(mapped(block.id), recordCopy(records('blocks').get(block.id)!, mapped(block.id), overrides));
        }
      }
    } else {
      const chapters = new Y.Map<Y.Map<unknown>>(), screens = new Y.Map<Y.Map<unknown>>(), guides = new Y.Map<Y.Map<unknown>>();
      target.set('chapters', chapters); target.set('screens', screens); target.set('overlays', guides);
      target.set('chapterOrder', order(draft.chapters.map(chapter => mapped(chapter.id))));
      for (const chapter of draft.chapters) {
        chapters.set(mapped(chapter.id), recordCopy(records('chapters').get(chapter.id)!, mapped(chapter.id), { screenOrder: order(chapter.screens.map(screen => mapped(screen.id))) }));
        for (const screen of chapter.screens) {
          screens.set(mapped(screen.id), recordCopy(records('screens').get(screen.id)!, mapped(screen.id), {
            overlayOrder: order(screen.overlays.map(guide => mapped(guide.id))),
            // Cards are always managed units; legacy Screens still omit flags.
            ...('cardKind' in screen ? {deleted:false} : {}),
          }));
          for (const guide of screen.overlays) {
            if (guide.type === 'highlight' || guide.type === 'text') {
              guides.set(mapped(guide.id), recordCopy(records('overlays').get(guide.id)!, mapped(guide.id), {screenId:mapped(screen.id),deleted:false}));
              continue;
            }
            const destination = { ...guide.destination };
            // Only a copied target can change identity. Missing/hidden references
            // stay literal and were reserved before allocation, so remain broken.
            if (destination.type === 'screen' && copiedScreens.has(destination.screenId)) destination.screenId = mapped(destination.screenId);
            if (destination.type === 'chapter' && copiedChapters.has(destination.chapterId)) destination.chapterId = mapped(destination.chapterId);
            const overrides: Record<string, unknown> = { destination: new Y.Map(Object.entries(destination)) };
            // CTAs always retain explicit native ownership, unlike legacy captured Guides.
            if (guide.type === 'cta') { overrides.screenId = mapped(screen.id); overrides.deleted = false; }
            const copied = recordCopy(records('overlays').get(guide.id)!, mapped(guide.id), overrides, guide.type === 'guide' ? ['screenId'] : []);
            guides.set(mapped(guide.id), copied);
          }
        }
      }
    }
    const state = Y.encodeStateAsUpdate(copy);
    if (state.byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
    return { state, canonical: materializeDraft(copy) };
  } finally { original.destroy(); copy.destroy(); }
}
