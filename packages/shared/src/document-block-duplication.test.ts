import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { copiedDocumentBlock, duplicateDocumentBlock } from './document-block-duplication';
import { buildCaptureDraft, createId, decodeDraft, createDocumentText, createDocumentCallout,
  createDocumentHeader, createDocumentDivider, createDocumentGif, createDocumentSection,
  removeDocumentSection, removeDocumentStep, createDocumentStep, removeDocumentDivider, documentBlockPlacement } from './index';
import type { DocumentBlock, DocumentDraft, DocumentStep } from './draft-types';
import type { DocumentBlockPlacement } from './document-ordering';
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_CANONICAL_BYTES, DRAFT_MAX_STATE_BYTES } from './draft-validation';

function write(map: Y.Map<unknown>, key: string, value: string) {
  const text = map.get(key) as Y.Text; text.delete(0, text.length); text.insert(0, value);
}
function richBody(body: Y.XmlFragment, plain?: string) {
  const paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
  text.insert(0, plain ?? '  Rich 🐙 prose  ', plain ? undefined : { bold: {} });
  paragraph.insert(0, [text]);
  if (!plain) {
    const linked = new Y.XmlText(); linked.insert(0, ' source ', { link: { href: 'https://example.test/source', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } });
    paragraph.insert(1, [new Y.XmlElement('hardBreak'), linked]);
    const list = new Y.XmlElement('bulletList'), item = new Y.XmlElement('listItem'), line = new Y.XmlElement('paragraph'), italic = new Y.XmlText();
    italic.insert(0, '  List entry  ', { italic: {} }); line.insert(0, [italic]); item.insert(0, [line]); list.insert(0, [item]);
    body.delete(0, body.length); body.insert(0, [paragraph, list]);
  } else { body.delete(0, body.length); body.insert(0, [paragraph]); }
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft('document', 'Document', '', [{ assetId: createId(), width: 800, height: 600,
    instruction: 'Source', altText: 'Image', sourceUrl: 'https://example.test/source', click: { x: .2, y: .3 } }]).state);
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
  const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
  const sectionId = draft().sections[0]!.id, sourceId = draft().sections[0]!.blocks[0]!.id;
  const gap = (): DocumentBlockPlacement => ({ sectionId, previousBlockId: draft().sections[0]!.blocks.at(-1)!.id, nextBlockId: null });
  const source = blocks.get(sourceId)!;
  write(source, 'title', '  Résumé 🐙  '); write(source, 'altText', '  Original image  ');
  richBody(source.get('body') as Y.XmlFragment);
  source.set('crop', { x: .1, y: .2, width: .8, height: .6 }); source.set('decorative', true);
  (source.get('annotations') as Y.Array<unknown>).push([
    { id: createId(), type: 'box', x: .1, y: .2, width: .3, height: .4, label: '  Box  ' },
    { id: createId(), type: 'arrow', x: .1, y: .1, endX: .8, endY: .9, label: '  Arrow  ' },
  ]);
  for (const kind of ['text', 'tip', 'alert', 'header', 'divider', 'gif'] as const) {
    const id = createId(), placement = gap();
    if (kind === 'text') createDocumentText(doc, id, placement, {});
    else if (kind === 'tip' || kind === 'alert') createDocumentCallout(doc, id, kind, placement, {});
    else if (kind === 'header') { createDocumentHeader(doc, id, 'Header', placement, {}); write(blocks.get(id)!, 'title', '  Saved Header  '); }
    else if (kind === 'divider') createDocumentDivider(doc, id, placement, {});
    else createDocumentGif(doc, id, { assetId: createId(), altText: '  GIF description  ', decorative: true }, placement, {});
    if (['text', 'tip', 'alert'].includes(kind)) richBody(blocks.get(id)!.get('body') as Y.XmlFragment);
  }
  return { doc, draft, root, blocks, sectionId, sourceId, gap };
}
const annotations = (block: DocumentBlock) => block.type === 'step' ? block.annotations.map(() => createId()) : [];
function expected(source: DocumentBlock, id: string, ids: string[]): DocumentBlock {
  return source.type === 'step' ? { ...structuredClone(source), id, annotations: source.annotations.map((mark, i) => ({ ...mark, id: ids[i]! })) } : { ...structuredClone(source), id };
}
test('all seven block kinds copy exact saved payload into independent values and native containers', () => {
  const f = fixture();
  try {
    const originals = f.draft().sections[0]!.blocks;
    expect(originals.map(block => block.type)).toEqual(['step', 'text', 'tip', 'alert', 'header', 'divider', 'gif']);
    for (const source of originals) {
      const id = createId(), ids = annotations(source), target = expected(source, id, ids), placement = f.gap();
      const pure = copiedDocumentBlock(source, id, ids);
      expect(pure).toEqual(target); expect(pure).not.toBe(source);
      if ('body' in pure && 'body' in source) { expect(pure.body).not.toBe(source.body); expect(pure.body.content[0]).not.toBe(source.body.content[0]); }
      if (pure.type === 'step' && source.type === 'step') {
        expect(pure.crop).not.toBe(source.crop); expect(pure.annotations[0]).not.toBe(source.annotations[0]);
        pure.annotations[0]!.label = 'Changed detached copy'; pure.crop!.x = .05;
        expect(source.annotations[0]!.label).toBe('  Box  '); expect(source.crop!.x).toBe(.1);
      }
      expect(duplicateDocumentBlock(f.doc, id, source.id, ids, placement, {})).toEqual({ block: target, placement });
      expect(f.draft().sections[0]!.blocks.at(-1)).toEqual(target);
      const original = f.blocks.get(source.id)!, copy = f.blocks.get(id)!;
      expect(copy).not.toBe(original); expect(copy.get('deleted')).toBe(false);
      for (const key of ['title', 'altText', 'body', 'annotations']) {
        if (original.get(key) instanceof Y.AbstractType) { expect(copy.get(key)).toBeInstanceOf(Y.AbstractType); expect(copy.get(key)).not.toBe(original.get(key)); }
      }
      expect(f.draft().sections[0]!.blocks.find(block => block.id === source.id)).toEqual(source);
    }
    const screenshotlessId = createId();
    createDocumentStep(f.doc, screenshotlessId, 'Write a summary', f.gap(), {});
    richBody(f.blocks.get(screenshotlessId)!.get('body') as Y.XmlFragment);
    f.blocks.get(f.sourceId)!.delete('decorative');
    for (const sourceId of [screenshotlessId, f.sourceId]) {
      const source = f.draft().sections[0]!.blocks.find(block => block.id === sourceId) as DocumentStep;
      const id = createId(), ids = annotations(source), target = expected(source, id, ids);
      expect(source.decorative).toBeUndefined();
      expect(copiedDocumentBlock(source, id, ids)).toEqual(target);
      duplicateDocumentBlock(f.doc, id, source.id, ids, f.gap(), {});
      expect(f.draft().sections[0]!.blocks.at(-1)).toEqual(target);
      if (sourceId === screenshotlessId) { expect(source.assetId).toBeNull(); expect(source.annotations).toEqual([]); }
      else { expect(source.assetId).not.toBeNull(); expect(source.altText).toBe('  Original image  '); }
    }
  } finally { f.doc.destroy(); }
});
test('later native source edits and source deletion leave the copied rich Step and shared asset unchanged', () => {
  const f = fixture();
  try {
    const source = f.draft().sections[0]!.blocks[0] as DocumentStep, id = createId(), ids = annotations(source);
    const target = expected(source, id, ids); duplicateDocumentBlock(f.doc, id, source.id, ids, f.gap(), {});
    write(f.blocks.get(source.id)!, 'title', 'Later source'); richBody(f.blocks.get(source.id)!.get('body') as Y.XmlFragment, 'Later prose');
    (f.blocks.get(source.id)!.get('annotations') as Y.Array<unknown>).delete(0, 2);
    removeDocumentStep(f.doc, source.id, documentBlockPlacement(f.draft(), source.id), {});
    expect(f.draft().sections[0]!.blocks.find(block => block.id === id)).toEqual(target);
    expect((target as DocumentStep).assetId).toBe(source.assetId);
  } finally { f.doc.destroy(); }
});
test('invalid identities, annotation allocation, stale gaps and origin reject without mutating caller state', () => {
  const f = fixture();
  try {
    const source = f.draft().sections[0]!.blocks[0] as DocumentStep, id = createId(), ids = annotations(source), before = Y.encodeStateAsUpdate(f.doc);
    const cases: Parameters<typeof duplicateDocumentBlock>[] = [
      [f.doc, 'bad', source.id, ids, f.gap(), {}], [f.doc, id, createId(), ids, f.gap(), {}],
      [f.doc, source.id, source.id, ids, f.gap(), {}], [f.doc, f.sectionId, source.id, ids, f.gap(), {}],
      [f.doc, f.draft().sections[0]!.blocks[1]!.id, source.id, ids, f.gap(), {}],
      [f.doc, source.annotations[0]!.id, source.id, ids, f.gap(), {}],
      [f.doc, id, source.id, [], f.gap(), {}], [f.doc, id, source.id, [ids[0]!], f.gap(), {}],
      [f.doc, id, source.id, [ids[0]!, ids[0]!], f.gap(), {}], [f.doc, id, source.id, [id, ids[1]!], f.gap(), {}],
      [f.doc, id, source.id, [f.sectionId, ids[1]!], f.gap(), {}], [f.doc, id, source.id, [source.id, ids[1]!], f.gap(), {}],
      [f.doc, id, source.id, [f.draft().sections[0]!.blocks[1]!.id, ids[1]!], f.gap(), {}],
      [f.doc, id, source.id, [source.annotations[0]!.id, ids[1]!], f.gap(), {}],
      [f.doc, id, source.id, ids, { ...f.gap(), previousBlockId: source.id }, {}],
      [f.doc, id, source.id, ids, { ...f.gap(), sectionId: createId() }, {}],
      [f.doc, id, source.id, ids, f.gap(), null as unknown as object],
    ];
    for (const args of cases) { expect(() => duplicateDocumentBlock(...args)).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    expect(() => copiedDocumentBlock(source, source.id, ids)).toThrow();
    expect(() => copiedDocumentBlock(source, id, [source.annotations[0]!.id, ids[1]!])).toThrow();
  } finally { f.doc.destroy(); }
});
test('hidden sources and hidden annotation/record identities are unavailable for allocation or gap review', () => {
  const f = fixture();
  try {
    const source = f.draft().sections[0]!.blocks[0] as DocumentStep, ids = annotations(source), newId = createId();
    const visibleStepId = createId();
    duplicateDocumentBlock(f.doc, visibleStepId, source.id, ids, f.gap(), {});
    removeDocumentStep(f.doc, source.id, documentBlockPlacement(f.draft(), source.id), {});
    const before = Y.encodeStateAsUpdate(f.doc), visible = f.draft().sections[0]!.blocks[0]!;
    for (const args of [
      [f.doc, newId, source.id, ids, f.gap(), {}],
      [f.doc, source.id, visible.id, [], f.gap(), {}],
      [f.doc, source.annotations[0]!.id, visible.id, [], f.gap(), {}],
      [f.doc, newId, visibleStepId, [source.annotations[0]!.id, createId()], f.gap(), {}],
      [f.doc, newId, visibleStepId, [source.id, createId()], f.gap(), {}],
      [f.doc, newId, visible.id, [], { sectionId: f.sectionId, previousBlockId: source.id, nextBlockId: visible.id }, {}],
    ] as Parameters<typeof duplicateDocumentBlock>[]) { expect(() => duplicateDocumentBlock(...args)).toThrow(); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
    const extra = createId(); createDocumentSection(f.doc, extra, 'Hidden', { previousSectionId: f.sectionId, nextSectionId: null }, {});
    removeDocumentSection(f.doc, extra, { previousSectionId: f.sectionId, nextSectionId: null }, {});
    const hidden = Y.encodeStateAsUpdate(f.doc);
    expect(() => duplicateDocumentBlock(f.doc, newId, visible.id, [], { sectionId: extra, previousBlockId: null, nextBlockId: null }, {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(hidden);
  } finally { f.doc.destroy(); }
});
test('retained hidden block records count toward the allocation limit', () => {
  const f = fixture();
  try {
    for (let i = f.blocks.size; i < DRAFT_MAX_ACTIONS; i++) {
      const id = createId(), placement = f.gap(); createDocumentDivider(f.doc, id, placement, {});
      removeDocumentDivider(f.doc, id, documentBlockPlacement(f.draft(), id), {});
    }
    expect(f.draft().sections[0]!.blocks).toHaveLength(7);
    const before = Y.encodeStateAsUpdate(f.doc), source = f.draft().sections[0]!.blocks[0]!;
    expect(() => duplicateDocumentBlock(f.doc, createId(), source.id, annotations(source), f.gap(), {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.doc.destroy(); }
});
test('complete canonical body budget is checked before caller mutation', () => {
  const f = fixture();
  try {
    for (const block of f.draft().sections[0]!.blocks) if ('body' in block) richBody(f.blocks.get(block.id)!.get('body') as Y.XmlFragment, 'x'.repeat(100_000));
    for (let i = 0; i < 6; i++) { const id = createId(); createDocumentText(f.doc, id, f.gap(), {}); richBody(f.blocks.get(id)!.get('body') as Y.XmlFragment, 'x'.repeat(100_000)); }
    expect(new TextEncoder().encode(JSON.stringify(f.draft())).byteLength).toBeLessThan(DRAFT_MAX_CANONICAL_BYTES);
    const before = Y.encodeStateAsUpdate(f.doc), source = f.draft().sections[0]!.blocks[0]!;
    expect(() => duplicateDocumentBlock(f.doc, createId(), source.id, annotations(source), f.gap(), {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.doc.destroy(); }
});
test('native retained tombstones consume the encoded budget even with a small visible canonical Draft', () => {
  const f = fixture();
  try {
    f.doc.gc = false;
    const body = f.blocks.get(f.sourceId)!.get('body') as Y.XmlFragment;
    for (let i = 0; i < 20; i++) richBody(body, 'x'.repeat(100_000));
    const before = Y.encodeStateAsUpdate(f.doc); expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
    const source = f.draft().sections[0]!.blocks[0]!;
    expect(() => duplicateDocumentBlock(f.doc, createId(), source.id, annotations(source), f.gap(), {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.doc.destroy(); }
});
