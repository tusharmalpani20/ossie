import {expect, test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft, createId, createDemoTextNote, decodeDraft, createDemoCta, createDemoHighlight, removeDemoTextNote, createDemoChapter, deleteDemoChapter, deleteDemoScreen} from './index';
import {getDraftTextNoteSave, editDraftTextNoteSave, validateDemoTextNoteSave, canonicalDemoTextNoteSave} from './demo-text-note-save';
import {DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES, materializeDraft} from './draft-validation';
import {DRAFT_BODY_MAX_CHARACTERS} from './draft-body-validation';
function fixture(gc = true, gcFilter?: (item: Y.Item) => boolean) {
  const doc = new Y.Doc({gc, ...(gcFilter ? {gcFilter} : {})});
  Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: {x: .5, y: .5}}]).state);
  const read = () => {const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== 'demo') throw Error('Demo required'); return draft;};
  const chapter = read().chapters[0]!, screen = chapter.screens[0]!, guideId = screen.overlays[0]!.id, id = createId(), placement = {screenId: screen.id, previousOverlayId: guideId, nextOverlayId: null};
  createDemoTextNote(doc, id, {title: 'Caption', rect: {x: .1, y: .2, width: .4, height: .3}}, placement, {});
  const root = doc.getMap('draft'), map = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, title = map.get('title') as Y.Text, body = map.get('body') as Y.XmlFragment, paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
  // Geometry saves must continue preserving legacy rich text and marks literally.
  body.delete(0,body.length);body.insert(0,[paragraph]);
  title.insert(0, '  '); text.insert(0, '<script>literal</script>', {bold: {}}); paragraph.insert(0, [text]);
  return {doc, read, chapter, screen, guideId, id, placement, root, map, title, body, paragraph, text, rect: map.get('rect') as Y.Map<number>};
}
test('rectangle-only Note review excludes independently autosaved literal Name and rich body', () => {
  const f = fixture();
  try {expect(getDraftTextNoteSave(f.doc, f.id)).toEqual({rect: {x: .1, y: .2, width: .4, height: .3}});} finally {f.doc.destroy();}
});


test('position forward/back/forward preserves later peer Name/formatting and every original native root', () => {
  const f = fixture();
  try {
    const before = getDraftTextNoteSave(f.doc, f.id), after = {rect: {...before.rect, x: .3}}, oldY = f.rect._map.get('y')?.id, titleItem = f.map._map.get('title')?.id, bodyItem = f.map._map.get('body')?.id;
    expect(editDraftTextNoteSave(f.doc, f.id, after, {})).toBe(true);
    const peer = new Y.Doc();
    try {
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
      const map = (peer.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)!, title = map.get('title') as Y.Text;
      title.insert(title.length, '  Peer name  ');
      const text = ((map.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
      text.format(0, text.length, {bold: null, italic: {}}); text.insert(text.length, ' peer', {bold: {}});
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
    } finally {peer.destroy();}
    const literal = f.read().chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)!;
    if (literal.type !== 'text') throw Error('Note required');
    expect(literal.title).toBe('  Caption  Peer name  ');
    expect(literal.body).toEqual({type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '<script>literal</script>', marks: [{type: 'italic'}]}, {type: 'text', text: ' peer', marks: [{type: 'bold'}]}]}]});
    for (const bundle of [before, after]) {
      expect(editDraftTextNoteSave(f.doc, f.id, bundle, {})).toBe(true);
      const current = f.read().chapters[0]!.screens[0]!.overlays.find(o => o.id === f.id)!;
      expect(current).toEqual({...literal, rect: bundle.rect});
      expect((f.root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.id)).toBe(f.map);
      expect(f.map.get('title')).toBe(f.title); expect(f.map.get('body')).toBe(f.body); expect(f.map.get('rect')).toBe(f.rect);
      expect(f.body.get(0)).toBe(f.paragraph); expect(f.paragraph.get(0)).toBe(f.text);
      expect(f.map._map.get('title')?.id).toEqual(titleItem); expect(f.map._map.get('body')?.id).toEqual(bodyItem); expect(f.rect._map.get('y')?.id).toEqual(oldY);
    }
    expect(f.read().chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([f.guideId, f.id]);
    const copy = getDraftTextNoteSave(f.doc, f.id); copy.rect.x = .5;
    expect(getDraftTextNoteSave(f.doc, f.id)).toEqual(after);
  } finally {f.doc.destroy();}
});

test('no-op and invalid geometry/prose substitution leave native bytes unchanged', () => {
  const f = fixture();
  try {
    const bytes = Y.encodeStateAsUpdate(f.doc), before = getDraftTextNoteSave(f.doc, f.id);
    expect(canonicalDemoTextNoteSave(before)).toBe('{"rect":{"x":0.1,"y":0.2,"width":0.4,"height":0.3}}');
    expect(editDraftTextNoteSave(f.doc, f.id, {rect: {height: .3, width: .4, y: .2, x: .1}}, {})).toBe(false);
    for (const value of [null, [], {}, {...before, title: 'Replacement'}, {...before, body: {type: 'doc', content: []}}, {...before, destination: {type: 'finish'}}, {...before, [Symbol('extra')]: true}, {rect: {...before.rect, x: NaN}}, {rect: {...before.rect, width: 0}}, {rect: {...before.rect, height: -1}}, {rect: {...before.rect, y: .9}}, {rect: {...before.rect, x: Infinity}}, {rect: {...before.rect, x: '0.2'}}, {rect: {...before.rect, extra: true}}, {rect: {...before.rect, [Symbol('extra')]: true}}]) {
      expect(() => validateDemoTextNoteSave(value)).toThrow();
      expect(() => editDraftTextNoteSave(f.doc, f.id, value as never, {})).toThrow();
    }
    expect(() => editDraftTextNoteSave(f.doc, f.id, {rect: {...before.rect, x: .3}}, null as never)).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  } finally {f.doc.destroy();}
});

test('wrong Overlay kinds, hidden Note/parents and changed permanent owner reject without mutation', () => {
  for (const kind of ['guide', 'cta', 'highlight', 'hidden', 'screen', 'chapter', 'owner', 'document'] as const) {
    const f = fixture();
    try {
      let target = f.id;
      if (kind === 'guide') target = f.guideId;
      if (kind === 'cta' || kind === 'highlight') {
        target = createId(); const gap = {screenId: f.screen.id, previousOverlayId: f.id, nextOverlayId: null};
        if (kind === 'cta') createDemoCta(f.doc, target, {title: 'CTA', accessibleText: 'CTA', rect: {x: .2, y: .3, width: .4, height: .1}, style: 'primary', destination: {type: 'finish'}}, gap, {});
        else createDemoHighlight(f.doc, target, {title: 'Highlight', tooltip: '', rect: {x: .2, y: .3, width: .4, height: .1}, style: 'outline', intensity: 'medium', color: 'primary'}, gap, {});
      }
      if (kind === 'hidden') removeDemoTextNote(f.doc, f.id, f.placement, {});
      if (kind === 'screen') deleteDemoScreen(f.doc, f.screen.id, {chapterId: f.chapter.id, previousScreenId: null, nextScreenId: null}, {});
      if (kind === 'chapter') {const other = createId(); createDemoChapter(f.doc, other, {title: 'Other'}, {previousChapterId: f.chapter.id, nextChapterId: null}, {}); deleteDemoChapter(f.doc, f.chapter.id, {previousChapterId: null, nextChapterId: other}, {});}
      if (kind === 'owner') f.map.set('screenId', createId());
      if (kind === 'document') f.root.set('kind', 'document');
      if (kind === 'hidden' || kind === 'screen' || kind === 'chapter') expect(() => materializeDraft(f.doc)).not.toThrow();
      const bytes = Y.encodeStateAsUpdate(f.doc);
      expect(() => getDraftTextNoteSave(f.doc, target)).toThrow();
      expect(() => editDraftTextNoteSave(f.doc, target, {rect: {x: .3, y: .2, width: .4, height: .3}}, {})).toThrow();
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {f.doc.destroy();}
  }
});

test('same-clock scratch preflight respects retained encoded bytes and custom GC policy', () => {
  for (const customGc of [false, true]) {
    const f = fixture(customGc, customGc ? () => false : undefined);
    try {
      const summary = f.root.get('summary') as Y.Text, padding = DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(f.doc).byteLength - 50;
      summary.insert(0, 'x'.repeat(padding)); summary.delete(0, padding);
      const bytes = Y.encodeStateAsUpdate(f.doc);
      expect(bytes.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES); expect(() => materializeDraft(f.doc)).not.toThrow();
      expect(() => editDraftTextNoteSave(f.doc, f.id, {rect: {x: .3, y: .4, width: .5, height: .6}}, {})).toThrow();
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    } finally {f.doc.destroy();}
  }
});

test('retained canonical budget overflow rejects geometry before any live coordinate Item changes', () => {
  const f = fixture();
  try {
    const overlays = f.root.get('overlays') as Y.Map<Y.Map<unknown>>, guide = overlays.get(f.guideId)!, source = f.read().chapters[0]!.screens[0]!.overlays[0]!;
    if (source.type !== 'guide') throw Error('Guide required');
    const hidden: typeof source[] = [];
    for (let i = 0; i < 11; i++) {const id = createId(), copy = guide.clone(); overlays.set(id, copy); copy.set('id', id); copy.set('screenId', f.screen.id); copy.set('deleted', true); hidden.push({...source, id});}
    const encoder = new TextEncoder();
    let remaining = DRAFT_MAX_CANONICAL_BYTES - 5 - encoder.encode(JSON.stringify(materializeDraft(f.doc))).byteLength - encoder.encode(JSON.stringify(hidden)).byteLength;
    for (const map of overlays.values()) if (map.get('type') === 'guide') {const body = map.get('body') as Y.Text, count = Math.min(remaining, DRAFT_BODY_MAX_CHARACTERS); body.insert(0, 'x'.repeat(count)); remaining -= count;}
    expect(remaining).toBe(0); expect(() => materializeDraft(f.doc)).not.toThrow();
    const bytes = Y.encodeStateAsUpdate(f.doc);
    expect(() => editDraftTextNoteSave(f.doc, f.id, {rect: {x: .100000000000001, y: .2, width: .4, height: .3}}, {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
  } finally {f.doc.destroy();}
});
