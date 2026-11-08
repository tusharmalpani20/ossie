import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ulid } from 'ulid';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { describeCaptureParents, describeCaptureEntries, validateCaptureTarget, validateCaptureParentPage, validateCaptureEntryPage, type CaptureEntryPage } from './capture-destination-choices';
import { createDocumentSection, removeDocumentSection } from './document-section-lifecycle';
import { DraftValidationError } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
const input = () => ({ assetId: ulid(), width: 800, height: 600, instruction: 'Source', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } });
const target = (kind: 'document' | 'demo') => ({ contentId: ulid(), kind, expectedGeneration: 2, expectedRevision: 8 });
function envelope(kind: 'document' | 'demo') {
  const selected = target(kind), projectId = ulid();
  return { scope: { target: selected, projectId, page: 1 }, content: { id: selected.contentId, projectId, kind, title: '  Current title  ', generation: 2, revision: 8 } };
}
test('exact target descriptors copy IDs/kind/fences without accepting fallback or renaming fields', () => {
  const raw = target('document'); expect(validateCaptureTarget(raw)).toEqual(raw); expect(validateCaptureTarget(raw)).not.toBe(raw);
  for (const value of [{ ...raw, title: 'Rename' }, { ...raw, contentId: 'invalid' }, { ...raw, kind: 'pdf' },
    { ...raw, expectedRevision: 0 }, { ...raw, expectedGeneration: 1.5 }, { ...raw, [Symbol('extra')]: true }])
    expect(() => validateCaptureTarget(value)).toThrow(DraftValidationError);
});
test('both native kinds produce paged minimal entry labels and exact preceding boundary', () => {
  for (const kind of ['document', 'demo'] as const) {
    const base = buildCaptureDraft(kind, 'Target', 'Private summary', Array.from({ length: 27 }, input));
    const doc = new Y.Doc(); Y.applyUpdate(doc, base.state);
    try {
      const draft = decodeDraft(base.state), parent = draft.kind === 'document' ? draft.sections[0]! : draft.chapters[0]!;
      const first = describeCaptureEntries(base.state, kind, parent.id, 1), second = describeCaptureEntries(base.state, kind, parent.id, 2);
      expect(first.items).toHaveLength(25); expect(first.previous).toBeNull();
      expect(second.items.map(item => item.position)).toEqual([26, 27]); expect(second.previous).toEqual(first.items[24]!);
      expect(second.items.map(item => item.ordinal)).toEqual([26, 27]);
      expect(describeCaptureEntries(base.state, kind, parent.id, 1000000)).toEqual(second);
      const { scope, content } = envelope(kind);
      expect(validateCaptureEntryPage({ content, ...second }, { ...scope, page: 2, parentId: parent.id })).toEqual({ content, ...second });
      expect(JSON.stringify(second)).not.toMatch(/assetId|sourceUrl|Private summary|destination|accessibleText/);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(base.state);
      const parents = describeCaptureParents(base.state, kind, 1);
      expect(parents.items).toEqual([{ id: parent.id, title: parent.title, position: 1, entryCount: 27 }]);
      expect(validateCaptureParentPage({ content, ...parents }, scope)).toEqual({ content, ...parents });
    } finally { doc.destroy(); }
  }
});
test('empty parents have a true empty first page and malformed scope/geometry/private extras reject', () => {
  for (const kind of ['document', 'demo'] as const) {
    const base = buildBlankDraft(kind, 'Blank', ''), parent = describeCaptureParents(base.state, kind, 1).items[0]!;
    const page = describeCaptureEntries(base.state, kind, parent.id, 99), { scope, content } = envelope(kind);
    const expected = { ...scope, page: 99, parentId: parent.id }, wire = { content, ...page };
    expect(page).toMatchObject({ items: [], previous: null, total: 0, page: 1, pageSize: 25 });
    expect(validateCaptureEntryPage(wire, expected)).toEqual(wire);
    for (const bad of [{ ...wire, draft: {} }, { ...wire, total: 1 }, { ...wire, pageSize: 50 },
      { ...wire, content: { ...content, revision: 9 } }, { ...wire, parent: { ...page.parent, id: ulid() } }])
      expect(validateCaptureEntryPage(bad, expected)).toBeNull();
    expect(validateCaptureEntryPage(wire, { ...expected, projectId: ulid() })).toBeNull();
    expect(() => describeCaptureEntries(base.state, kind, ulid(), 1)).toThrow(DocumentMoveConflict);
    for (const number of [0, 1.5, 1000001]) expect(() => describeCaptureParents(base.state, kind, number)).toThrow(DraftValidationError);
  }
});
test('hidden native parents/entries remain excluded and global Step numbers cross retained Sections', () => {
  const base = buildCaptureDraft('document', 'Target', '', [input(), input(), input()]), doc = new Y.Doc(); Y.applyUpdate(doc, base.state);
  try {
    const draft = decodeDraft(base.state); if (draft.kind !== 'document') throw Error('Document expected');
    const first = draft.sections[0]!, secondId = ulid(), thirdId = ulid();
    createDocumentSection(doc, secondId, 'Second', { previousSectionId: first.id, nextSectionId: null }, {});
    createDocumentSection(doc, thirdId, 'Hidden', { previousSectionId: secondId, nextSectionId: null }, {});
    const root = doc.getMap('draft'), sections = root.get('sections') as Y.Map<Y.Map<unknown>>, blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
    const order = sections.get(first.id)!.get('blockOrder') as Y.Array<string>;
    const moved = order.get(2); order.delete(2, 1); (sections.get(secondId)!.get('blockOrder') as Y.Array<string>).push([moved]);
    const hidden = order.get(0); blocks.get(hidden)!.set('deleted', true); order.delete(0, 1);
    removeDocumentSection(doc, thirdId, { previousSectionId: secondId, nextSectionId: null }, {});
    const bytes = Y.encodeStateAsUpdate(doc), identity = blocks.get(moved)!;
    expect(describeCaptureParents(bytes, 'document', 1).items.map(p => p.id)).toEqual([first.id, secondId]);
    expect(describeCaptureEntries(bytes, 'document', secondId, 1).items[0]?.ordinal).toBe(2);
    expect(() => describeCaptureEntries(bytes, 'document', thirdId, 1)).toThrow(DocumentMoveConflict);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes); expect(blocks.get(moved)).toBe(identity);
  } finally { doc.destroy(); }
});
test('entry page rejects forged preceding boundary or duplicate positions and fits bounded escaped labels', () => {
  const base = buildCaptureDraft('demo', 'Target', '', Array.from({ length: 51 }, () => ({ ...input(), instruction: '\u0001'.repeat(1000) })));
  const parent = describeCaptureParents(base.state, 'demo', 1).items[0]!, page = describeCaptureEntries(base.state, 'demo', parent.id, 2);
  const { scope, content } = envelope('demo'), expected = { ...scope, page: 2, parentId: parent.id }, wire = { content, ...page };
  expect(validateCaptureEntryPage(wire, expected)).not.toBeNull();
  for (const bad of [{ ...wire, previous: null }, { ...wire, previous: { ...page.previous, position: 1 } },
    { ...wire, items: page.items.map((item, index) => index === 1 ? page.items[0] : item) }, { ...wire, items: page.items.map(x => ({ ...x, sourceUrl: 'Private' })) }])
    expect(validateCaptureEntryPage(bad, expected)).toBeNull();
  expect(page.items).toHaveLength(25); expect(page.previous?.title).toHaveLength(1000);
  const full = { content, ...page };
  expect(new TextEncoder().encode(JSON.stringify(full)).byteLength).toBeLessThan(256 * 1024);
});

test('parent pages clamp while preserving active order and native labels beyond the first 25 Sections', () => {
  const base = buildBlankDraft('document', 'Target', ''), doc = new Y.Doc(); Y.applyUpdate(doc, base.state);
  try {
    const draft = decodeDraft(base.state); if (draft.kind !== 'document') throw Error('Document expected');
    const ids = [draft.sections[0]!.id];
    for (let number = 2; number <= 27; number++) {
      const next = ulid(); createDocumentSection(doc, next, `Source group ${number}`, { previousSectionId: ids.at(-1)!, nextSectionId: null }, {}); ids.push(next);
    }
    const label = (doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(ids[25]!)!.get('title') as Y.Text;
    label.delete(0, label.length); label.insert(0, '  Final source checks  ');
    const bytes = Y.encodeStateAsUpdate(doc), page = describeCaptureParents(bytes, 'document', 99), { scope, content } = envelope('document');
    expect(page).toEqual({ items: [{ id: ids[25], title: '  Final source checks  ', position: 26, entryCount: 0 },
      { id: ids[26], title: 'Source group 27', position: 27, entryCount: 0 }], total: 27, page: 2, pageSize: 25 });
    expect(describeCaptureParents(bytes, 'document', 1).items).toHaveLength(25);
    expect(validateCaptureParentPage({ content, ...page }, { ...scope, page: 99 })).toEqual({ content, ...page });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
  } finally { doc.destroy(); }
});

test('structural entries do not reset known Step numbering within one received page', () => {
  const { scope, content } = envelope('document'), parentId = ulid();
  const wire: CaptureEntryPage = { content, parent: { id: parentId, title: 'Sources', position: 1 }, previous: null, total: 3, page: 1, pageSize: 25,
    items: [{ id: ulid(), type: 'step', title: 'First', position: 1, ordinal: 1 },
      { id: ulid(), type: 'divider', title: null, position: 2, ordinal: null },
      { id: ulid(), type: 'step', title: 'Second', position: 3, ordinal: 2 }] };
  expect(validateCaptureEntryPage(wire, { ...scope, parentId })).toEqual(wire);
  expect(validateCaptureEntryPage({ ...wire, items: wire.items.map((item, index) => index === 2 ? { ...item, ordinal: 20 } : item) },
    { ...scope, parentId })).toBeNull();
});
test('native Demo parent page two clamps correctly and excludes hidden Chapter and Screen', () => {
  const base = buildCaptureDraft('demo', 'Target', '', [input(), input()]), doc = new Y.Doc(); Y.applyUpdate(doc, base.state);
  try {
    const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, order = root.get('chapterOrder') as Y.Array<string>;
    const ids = Array.from({ length: 26 }, () => ulid());
    doc.transact(() => {
      for (const key of ids) chapters.set(key, new Y.Map<unknown>([['id', key], ['title', new Y.Text('  Native Chapter  ')], ['screenOrder', new Y.Array<string>()], ['deleted', false]]));
      order.push(ids);
      const first = chapters.get(order.get(0))!, screens = root.get('screens') as Y.Map<Y.Map<unknown>>, entries = first.get('screenOrder') as Y.Array<string>;
      screens.get(entries.get(0))!.set('deleted', true); entries.delete(0, 1);
      chapters.get(ids[0]!)!.set('deleted', true); order.delete(1, 1);
    });
    const bytes = Y.encodeStateAsUpdate(doc), page = describeCaptureParents(bytes, 'demo', 999), { scope, content } = envelope('demo');
    expect(page).toMatchObject({ total: 26, page: 2, pageSize: 25 }); expect(page.items).toHaveLength(1);
    expect(page.items[0]).toEqual({ id: ids[25]!, title: '  Native Chapter  ', position: 26, entryCount: 0 });
    expect(validateCaptureParentPage({ content, ...page }, { ...scope, page: 999 })).toEqual({ content, ...page });
    expect(validateCaptureParentPage({ content, ...page, items: [{ ...page.items[0], position: 1 }] }, { ...scope, page: 999 })).toBeNull();
    expect(() => describeCaptureEntries(bytes, 'demo', ids[0]!, 1)).toThrow(DocumentMoveConflict);
    const visible = describeCaptureEntries(bytes, 'demo', order.get(0), 1);
    expect(visible.total).toBe(1); expect(visible.items[0]?.ordinal).toBe(1);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
  } finally { doc.destroy(); }
});
test('a full second entry page and its preceding label fit the 256KiB response ceiling', () => {
  const base = buildCaptureDraft('document', 'Target', '', Array.from({ length: 51 }, () => ({ ...input(), instruction: '\u0001'.repeat(1000) })));
  const parent = describeCaptureParents(base.state, 'document', 1).items[0]!, entries = describeCaptureEntries(base.state, 'document', parent.id, 2);
  const { content, scope } = envelope('document'), wire = { content, ...entries };
  expect(entries.items).toHaveLength(25); expect(entries.previous?.title).toHaveLength(1000);
  expect(validateCaptureEntryPage(wire, { ...scope, parentId: parent.id, page: 2 })).not.toBeNull();
  expect(new TextEncoder().encode(JSON.stringify(wire)).byteLength).toBeLessThan(256 * 1024);
});
