import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { buildCaptureDraft, buildBlankDraft, createId, decodeDraft, createDocumentText,
  createDocumentCallout, createDocumentHeader, createDocumentDivider, createDocumentGif,
  removeDocumentStep, documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft } from '@ossie/shared';
import { prepareDocumentBlockDuplicate } from './document-block-duplication';
import { ApiError } from './core';

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft('document', 'Document', '', [{ assetId: createId(), width: 800, height: 600,
    instruction: 'Source', altText: 'Image', sourceUrl: 'https://example.test/source', click: { x: .2, y: .3 } }]).state);
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
  const sectionId = draft().sections[0]!.id, sourceId = draft().sections[0]!.blocks[0]!.id;
  const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
  const gap = (): DocumentBlockPlacement => ({ sectionId, previousBlockId: draft().sections[0]!.blocks.at(-1)!.id, nextBlockId: null });
  const source = blocks.get(sourceId)!, title = source.get('title') as Y.Text;
  title.delete(0, title.length); title.insert(0, '  Saved 🐙 title  ');
  const body = source.get('body') as Y.XmlFragment, paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
  text.insert(0, '  Bold source  ', { bold: {} }); paragraph.insert(0, [text]);
  body.delete(0, body.length); body.insert(0, [paragraph]);
  source.set('crop', { x: .1, y: .2, width: .8, height: .6 }); source.set('decorative', true);
  (source.get('annotations') as Y.Array<unknown>).push([
    { id: createId(), type: 'box', x: .1, y: .2, width: .3, height: .4, label: '  Box  ' },
    { id: createId(), type: 'arrow', x: .1, y: .1, endX: .8, endY: .9, label: '  Arrow  ' },
  ]);
  for (const kind of ['text', 'tip', 'alert', 'header', 'divider', 'gif'] as const) {
    const id = createId();
    if (kind === 'text') createDocumentText(doc, id, gap(), {});
    else if (kind === 'tip' || kind === 'alert') createDocumentCallout(doc, id, kind, gap(), {});
    else if (kind === 'header') createDocumentHeader(doc, id, 'Header', gap(), {});
    else if (kind === 'divider') createDocumentDivider(doc, id, gap(), {});
    else createDocumentGif(doc, id, { assetId: createId(), altText: '  GIF description  ' }, gap(), {});
  }
  return { doc, draft, sourceId, blocks, gap };
}
test('server preparation copies all seven kinds with exact source provenance and server allocated fresh marks', () => {
  const f = fixture();
  try {
    for (const source of f.draft().sections[0]!.blocks) {
      const id = createId(), placement = f.gap(), result = prepareDocumentBlockDuplicate(f.doc, id, source.id, source.type, placement);
      const markIds = result.duplicateSource.annotationIds;
      expect(result.duplicateSource).toEqual({ blockId: source.id, blockDigest: createHash('sha256').update(JSON.stringify(source)).digest('hex'), annotationIds: markIds });
      const expected = structuredClone(source); expected.id = id;
      if (expected.type === 'step' && source.type === 'step') {
        expect(markIds).toHaveLength(source.annotations.length); expect(new Set(markIds).size).toBe(markIds.length);
        for (const markId of markIds) { expect(markId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/); expect(source.annotations.map(mark => mark.id)).not.toContain(markId); }
        expected.annotations.forEach((mark, index) => { mark.id = markIds[index]!; });
      } else expect(markIds).toEqual([]);
      expect(result.block).toEqual(expected); expect(result.placement).toEqual(placement);
      expect(f.draft().sections[0]!.blocks.at(-1)).toEqual(expected);
      expect(f.draft().sections[0]!.blocks.find(block => block.id === source.id)).toEqual(source);
      expect(f.blocks.get(id)).not.toBe(f.blocks.get(source.id));
      if ('body' in source) expect(f.blocks.get(id)!.get('body')).not.toBe(f.blocks.get(source.id)!.get('body'));
    }
    const source = f.blocks.get(f.sourceId)!, originalTitle = source.get('title') as Y.Text;
    const copies = f.draft().sections[0]!.blocks.filter(block => block.type === 'step').filter(block => block.id !== f.sourceId);
    originalTitle.delete(0, originalTitle.length); originalTitle.insert(0, 'Later source');
    (source.get('annotations') as Y.Array<unknown>).delete(0, 2);
    removeDocumentStep(f.doc, f.sourceId, documentBlockPlacement(f.draft(), f.sourceId), {});
    expect(f.draft().sections[0]!.blocks.filter(block => block.type === 'step')).toEqual(copies);
  } finally { f.doc.destroy(); }
});
test('wrong or hidden source and stale exact gap reject without changing caller bytes', () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc), stale = { ...f.gap(), previousBlockId: f.sourceId };
    for (const attempt of [
      () => prepareDocumentBlockDuplicate(f.doc, createId(), f.sourceId, 'text', f.gap()),
      () => prepareDocumentBlockDuplicate(f.doc, createId(), createId(), 'step', f.gap()),
      () => prepareDocumentBlockDuplicate(f.doc, createId(), f.sourceId, 'step', stale),
    ]) {
      try { attempt(); throw new Error('Expected rejection'); } catch (error) {
        expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(409);
      }
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    }
    removeDocumentStep(f.doc, f.sourceId, documentBlockPlacement(f.draft(), f.sourceId), {});
    const hidden = Y.encodeStateAsUpdate(f.doc);
    expect(() => prepareDocumentBlockDuplicate(f.doc, createId(), f.sourceId, 'step', f.gap())).toThrow(ApiError);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(hidden);
  } finally { f.doc.destroy(); }
});
test('a Demo draft cannot enter Document duplication preparation', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state); const before = Y.encodeStateAsUpdate(doc);
    expect(() => prepareDocumentBlockDuplicate(doc, createId(), createId(), 'step', { sectionId: createId(), previousBlockId: null, nextBlockId: null })).toThrow(ApiError);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});
