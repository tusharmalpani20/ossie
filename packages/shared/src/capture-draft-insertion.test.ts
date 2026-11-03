import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ulid } from 'ulid';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { prepareDocumentCaptureInsertion } from './capture-draft-insertion';
import type { CaptureDraftInput, DocumentDraft } from './draft-types';
import { DraftValidationError } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { createDocumentSection, removeDocumentSection } from './document-section-lifecycle';
const action = (instruction = 'Open settings'): CaptureDraftInput => ({ assetId: ulid(), width: 800, height: 600,
  instruction, altText: 'Settings on a purple page', sourceUrl: 'https://example.test/settings', click: { x: .25, y: .75 } });
function load(bytes: Uint8Array) { const doc = new Y.Doc(); Y.applyUpdate(doc, bytes); return doc; }
function document(bytes: Uint8Array) { const draft = decodeDraft(bytes); if (draft.kind !== 'document') throw Error('Expected Document'); return draft; }
function end(draft: DocumentDraft) { const section = draft.sections[0]!; return { sectionId: section.id, previousBlockId: section.blocks.at(-1)?.id ?? null, nextBlockId: null }; }

test('a reviewed middle batch preserves existing native containers and content when its delta merges', () => {
  const base = buildCaptureDraft('document', 'Original title', 'Original summary', [action('Before'), action('After')]);
  const doc = load(base.state);
  try {
    const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
    const before = document(base.state), [first, last] = before.sections[0]!.blocks;
    const block = blocks.get(first!.id)!, title = block.get('title') as Y.Text, body = block.get('body') as Y.XmlFragment;
    const annotations = block.get('annotations') as Y.Array<unknown>;
    annotations.push([{ id: ulid(), type: 'highlight', x: .1, y: .2, width: .3, height: .2, label: 'Existing target' }]);
    block.set('crop', { x: .05, y: .1, width: .9, height: .8 });
    title.delete(0, title.length); title.insert(0, '  Native padded title  ');
    // Existing historical rich prose must survive a capture alongside new Markdown Steps.
    const paragraph = new Y.XmlElement('paragraph'); body.delete(0,body.length);body.insert(0,[paragraph]);
    const prose = new Y.XmlText(); prose.insert(0, 'Existing rich prose', { bold: {} }); paragraph.insert(0, [prose]);
    const state = Y.encodeStateAsUpdate(doc), vector = Y.encodeStateVector(doc), original = document(state);
    const inputs = [action('Captured first'), action('Captured second')], inputSnapshot = JSON.stringify(inputs);
    const result = prepareDocumentCaptureInsertion(state, inputs, { sectionId: before.sections[0]!.id, previousBlockId: first!.id, nextBlockId: last!.id });
    expect(document(state)).toEqual(original); expect(JSON.stringify(inputs)).toBe(inputSnapshot);
    expect(result.insertedIds).toHaveLength(2); expect(new Set(result.insertedIds).size).toBe(2);
    const after = document(result.state);
    expect(after.title).toBe(original.title); expect(after.summary).toBe(original.summary);
    expect(after.sections[0]!.blocks.map(value => value.id)).toEqual([first!.id, ...result.insertedIds, last!.id]);
    expect(after.sections[0]!.blocks.filter(value => !result.insertedIds.includes(value.id))).toEqual(original.sections[0]!.blocks);
    expect(after.sections[0]!.blocks.slice(1, 3)).toMatchObject(inputs.map(value => ({ type: 'step', title: value.instruction, assetId: value.assetId, altText: value.altText, sourceUrl: value.sourceUrl, annotations: [] })));
    expect(result.canonical).toEqual(after);
    const prepared = load(result.state);
    try { Y.applyUpdate(doc, Y.encodeStateAsUpdate(prepared, vector)); } finally { prepared.destroy(); }
    expect(blocks.get(first!.id)).toBe(block); expect(block.get('title')).toBe(title); expect(block.get('body')).toBe(body); expect(block.get('annotations')).toBe(annotations);
    expect(document(Y.encodeStateAsUpdate(doc))).toEqual(after);
  } finally { doc.destroy(); }
});

test('empty and end gaps add fresh managed captured Steps without changing the Section', () => {
  for (const base of [buildBlankDraft('document', 'Blank', ''), buildCaptureDraft('document', 'Populated', '', [action('Existing')])]) {
    const before = document(base.state), result = prepareDocumentCaptureInsertion(base.state, [action('  Captured Unicode Ω  ')], end(before));
    const after = document(result.state), last = after.sections[0]!.blocks.at(-1)!;
    expect(after.sections[0]!.id).toBe(before.sections[0]!.id); expect(after.sections[0]!.title).toBe(before.sections[0]!.title);
    expect(last).toMatchObject({ title: 'Captured Unicode Ω', body: { type: 'doc', content: [{ type: 'markdown', text: '' }] } });
    const doc = load(result.state);
    try { expect(((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(last.id))!.get('deleted')).toBe(false); }
    finally { doc.destroy(); }
  }
});

test('stale adjacent gaps and missing Section fail instead of silently appending', () => {
  const base = buildCaptureDraft('document', 'Existing', '', [action('Before'), action('After')]), before = document(base.state), section = before.sections[0]!;
  const gap = { sectionId: section.id, previousBlockId: section.blocks[0]!.id, nextBlockId: section.blocks[1]!.id };
  const peer = prepareDocumentCaptureInsertion(base.state, [action('Peer insertion')], gap);
  expect(() => prepareDocumentCaptureInsertion(peer.state, [action()], gap)).toThrow(DocumentMoveConflict);
  expect(() => prepareDocumentCaptureInsertion(base.state, [action()], { ...gap, sectionId: ulid() })).toThrow(DocumentMoveConflict);
  expect(() => prepareDocumentCaptureInsertion(base.state, [action()], { ...end(before), previousBlockId: null })).toThrow(DocumentMoveConflict);
});

test('all retained records count toward bounds, including hidden Steps', () => {
  const base = buildCaptureDraft('document', 'Full retained source', '', Array.from({ length: 200 }, () => action())), doc = load(base.state);
  try {
    const before = document(base.state), section = before.sections[0]!, root = doc.getMap('draft');
    const blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, parent = (root.get('sections') as Y.Map<Y.Map<unknown>>).get(section.id)!;
    const order = parent.get('blockOrder') as Y.Array<string>; blocks.get(order.get(0))!.set('deleted', true); order.delete(0, 1);
    const state = Y.encodeStateAsUpdate(doc), visible = document(state); expect(visible.sections[0]!.blocks).toHaveLength(199);
    expect(() => prepareDocumentCaptureInsertion(state, [action()], end(visible))).toThrow(DraftValidationError);
    expect(document(Y.encodeStateAsUpdate(doc))).toEqual(visible);
  } finally { doc.destroy(); }
});

test('malformed inputs or wrong kind never alter source bytes', () => {
  const base = buildBlankDraft('document', 'Existing', ''), before = new Uint8Array(base.state), placement = end(document(base.state));
  for (const inputs of [[], Array.from({ length: 201 }, () => action()), [{ ...action(), width: 0 }], [{ ...action(), click: { x: 2, y: 0 } }], [{ ...action(), sourceUrl: 'https://user:secret@example.test/' }]]) {
    expect(() => prepareDocumentCaptureInsertion(base.state, inputs, placement)).toThrow(DraftValidationError);
    expect(base.state).toEqual(before);
  }
  expect(() => prepareDocumentCaptureInsertion(buildBlankDraft('demo', 'Wrong kind', '').state, [action()], placement)).toThrow(DraftValidationError);
});


test('a retained hidden destination is rejected even though its native Section still exists', () => {
  const base = buildCaptureDraft('document', 'Existing', '', [action()]), doc = load(base.state);
  try {
    const first = document(base.state).sections[0]!, secondId = ulid();
    createDocumentSection(doc, secondId, 'Remaining Section', { previousSectionId: first.id, nextSectionId: null }, {});
    removeDocumentSection(doc, first.id, { previousSectionId: null, nextSectionId: secondId }, {});
    const hidden = Y.encodeStateAsUpdate(doc); expect(document(hidden).sections.map(value => value.id)).toEqual([secondId]);
    expect(() => prepareDocumentCaptureInsertion(hidden, [action()], { sectionId: first.id, previousBlockId: first.blocks[0]!.id, nextBlockId: null })).toThrow(DocumentMoveConflict);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(hidden);
  } finally { doc.destroy(); }
});

test('aggregate canonical payload overflow rejects the entire otherwise valid batch', () => {
  const base = buildCaptureDraft('document', 'Large existing prose', '', Array.from({ length: 10 }, () => action())), doc = load(base.state);
  try {
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    for (const block of blocks.values()) {
      const body = block.get('body') as Y.XmlFragment, prose = new Y.XmlText(); prose.insert(0, 'x'.repeat(100000));
      (body.get(0) as Y.XmlElement).insert(0, [prose]);
    }
    const state = Y.encodeStateAsUpdate(doc), before = document(state);
    const inputs = Array.from({ length: 30 }, () => ({ ...action('a'.repeat(1000)), altText: 'b'.repeat(1000) }));
    expect(() => prepareDocumentCaptureInsertion(state, inputs, end(before))).toThrow(DraftValidationError);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(state); expect(document(state)).toEqual(before);
  } finally { doc.destroy(); }
});
