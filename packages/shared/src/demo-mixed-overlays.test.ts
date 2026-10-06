import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, buildDuplicateDraft, createId, decodeDraft } from './index';
import type { DemoDraft, DemoCta } from './draft-types';
import { demoGuideRecords, deleteDemoGuide } from './demo-guide-lifecycle';
import { getDraftGuidePoint } from './demo-guide-position';
import { getDraftGuideAppearanceMap } from './demo-guide-appearance';
import { getDraftGuideDestination } from './demo-guide-destination';
import { duplicateDemoScreen } from './demo-screen-duplication';
import { replaceDemoScreenImage, restoreDemoScreenImage } from './demo-screen-replacement';
import { demoPublicationReadiness } from './demo-publication-readiness';
import { demoNavigation } from './demo-navigation';

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft('demo', 'Mixed', '', [{ assetId: createId(), width: 800, height: 600,
    instruction: 'Legacy Guide', altText: 'Original image', sourceUrl: null, click: { x: .25, y: .5 } }]).state);
  const read = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  const first = read().chapters[0]!, screenId = first.screens[0]!.id;
  const legacy = JSON.stringify(first.screens[0]!.overlays[0]);
  const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
  const screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
  const id = createId();
  const cta: DemoCta = { id, type: 'cta', title: '  Continue 🐙  ', accessibleText: '  Follow this action  ',
    rect: { x: .3, y: .4, width: .25, height: .1 }, trigger: 'click', enabled: true,
    destination: { type: 'screen', screenId }, style: 'neutral' };
  doc.transact(() => {
    overlays.set(id, new Y.Map<unknown>([['id', id], ['type', 'cta'], ['title', new Y.Text(cta.title)],
      ['accessibleText', new Y.Text(cta.accessibleText)], ['rect', new Y.Map(Object.entries(cta.rect))],
      ['trigger', 'click'], ['enabled', true], ['destination', new Y.Map(Object.entries(cta.destination))],
      ['style', cta.style], ['screenId', screenId], ['deleted', false]]));
    (screens.get(screenId)!.get('overlayOrder') as Y.Array<string>).push([id]);
  });
  return { doc, read, screenId, chapterId: first.id, cta, overlays, screens, legacy };
}

test('mixed Overlay decoding preserves legacy Guide bytes and Guide-only paths reject CTA without mutation', () => {
  const f = fixture();
  try {
    const screen = f.read().chapters[0]!.screens[0]!;
    expect(JSON.stringify(screen.overlays[0])).toBe(f.legacy);
    expect(screen.overlays[1]).toEqual(f.cta);
    expect(demoGuideRecords(f.doc).map(r => r.id)).toEqual([screen.overlays[0]!.id]);
    const before = Y.encodeStateAsUpdate(f.doc);
    for (const get of [getDraftGuidePoint, getDraftGuideAppearanceMap, getDraftGuideDestination])
      expect(() => get(f.doc, f.cta.id)).toThrow();
    expect(() => deleteDemoGuide(f.doc, f.cta.id, { screenId: f.screenId,
      previousGuideId: screen.overlays[0]!.id, nextGuideId: null }, {})).toThrow();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(demoNavigation(f.read()).destinations.find(r => r.overlayId === f.cta.id)).toMatchObject({ status: 'resolved', targetScreenId: f.screenId });
    const invalid = f.read(), cta=invalid.chapters[0]!.screens[0]!.overlays[1]!; if(cta.type!=='cta')throw Error('CTA required'); cta.accessibleText = ' ';
    expect(demoPublicationReadiness(invalid).issues).toContainEqual({ code: 'cta-accessible-text-required',
      location: { field: 'accessibleText', chapterId: f.chapterId, screenId: f.screenId, overlayId: f.cta.id } });
  } finally { f.doc.destroy(); }
});

test('Screen and whole-Draft duplication preserve CTA geometry/style with independent containers and remapped self destinations', () => {
  const f = fixture();
  const copyDoc = new Y.Doc();
  try {
    const newId = createId(), childIds = [createId(), createId()];
    const copy = duplicateDemoScreen(f.doc, newId, f.screenId, childIds,
      { chapterId: f.chapterId, previousScreenId: f.screenId, nextScreenId: null }, {}).screen;
    expect(copy.overlays[1]).toEqual({ ...f.cta, id: childIds[1], destination: { type: 'screen', screenId: newId } });
    const original = f.overlays.get(f.cta.id)!, cloned = f.overlays.get(childIds[1]!)!;
    for (const key of ['title', 'accessibleText', 'rect', 'destination']) expect(cloned.get(key)).not.toBe(original.get(key));
    (cloned.get('rect') as Y.Map<number>).set('x', .6);
    expect((original.get('rect') as Y.Map<number>).get('x')).toBe(.3);
    const duplicate = buildDuplicateDraft(Y.encodeStateAsUpdate(f.doc), 'Whole copy');
    Y.applyUpdate(copyDoc, duplicate.state);
    if (duplicate.canonical.kind !== 'demo') throw Error();
    const first = duplicate.canonical.chapters[0]!.screens[0]!, cta = first.overlays[1]!;
    expect(cta).toEqual({ ...f.cta, id: cta.id, destination: { type: 'screen', screenId: first.id } });
    const stored = (copyDoc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(cta.id)!;
    expect(stored.get('screenId')).toBe(first.id); expect(stored.get('deleted')).toBe(false);
  } finally { f.doc.destroy(); copyDoc.destroy(); }
});

test('image replacement hides and restores the complete mixed Overlay order without changing native payloads', () => {
  const f = fixture();
  try {
    const before = f.read().chapters[0]!.screens[0]!, ctaMap = f.overlays.get(f.cta.id)!;
    const types = ['title', 'accessibleText', 'rect', 'destination'].map(k => ctaMap.get(k));
    const replacement = replaceDemoScreenImage(f.doc, f.screenId, before, { assetId: createId(), altText: 'New image',
      width: 600, height: 800, fit: 'contain', keepGuides: false }, {});
    expect(replacement.after.overlays).toEqual([]); expect(ctaMap.get('deleted')).toBe(true);
    const restored = restoreDemoScreenImage(f.doc, f.screenId, replacement.after, before, {});
    expect(restored.after.overlays).toEqual(before.overlays); expect(ctaMap.get('deleted')).toBe(false);
    for (const [i, key] of ['title', 'accessibleText', 'rect', 'destination'].entries()) expect(ctaMap.get(key)).toBe(types[i]);
    expect(JSON.stringify(f.read().chapters[0]!.screens[0]!.overlays[0])).toBe(f.legacy);
  } finally { f.doc.destroy(); }
});
