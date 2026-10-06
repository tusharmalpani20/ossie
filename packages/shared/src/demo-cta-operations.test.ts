import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, canonicalDemoGuideProposal } from './index';
import { canonicalDemoCtaProposal, validateDemoCtaPlacement, type DemoCtaProposal } from './demo-cta-operations';
import { createDemoCta, removeDemoCta, restoreDemoCta } from './demo-cta-lifecycle';
import type { DemoCtaInput } from './draft-types';

const input: DemoCtaInput = { title: ' Continue ', accessibleText: ' Open next screen ', rect: { x: .1, y: .2, width: .4, height: .1 }, destination: { type: 'next' }, style: 'primary' };
const placement = { screenId: createId(), previousOverlayId: null, nextOverlayId: null };
const proposal: DemoCtaProposal & { contentId: string } = { contentId: createId(), generation: 1, action: 'create', ctaId: null,
  cta: input, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
const source = 'ABCDEF01-2345-6789-ABCD-0123456789AB';

test('CTA lifecycle grammar uses neutral exact gaps and independently frozen creation/delete/inverse shapes', () => {
  expect(JSON.parse(canonicalDemoCtaProposal(proposal))).toEqual({ ...proposal, cta: { ...input, title: 'Continue', accessibleText: 'Open next screen' } });
  expect(Object.keys(JSON.parse(canonicalDemoCtaProposal(proposal)))).toEqual(['contentId', 'generation', 'action', 'ctaId', 'cta', 'placement', 'expectedRevision', 'sourceOperationId', 'expectedOperationId']);
  expect(JSON.parse(canonicalDemoCtaProposal({ ...proposal, generation: 999999999 })).generation).toBe(999999999);
  const ctaId = createId();
  expect(JSON.parse(canonicalDemoCtaProposal({ ...proposal, action: 'delete', ctaId, cta: null }))).toEqual({ ...proposal, action: 'delete', ctaId, cta: null });
  for (const action of ['remove', 'restore'] as const) expect(JSON.parse(canonicalDemoCtaProposal({ ...proposal, action, ctaId, cta: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: source })))
    .toEqual({ ...proposal, action, ctaId, cta: null, expectedRevision: null, sourceOperationId: source.toLowerCase(), expectedOperationId: source.toLowerCase() });
  expect(validateDemoCtaPlacement({ ...placement, previousOverlayId: ctaId })).toEqual({ ...placement, previousOverlayId: ctaId });
  expect(() => canonicalDemoGuideProposal(proposal as never)).toThrow();
});

test('CTA wire rejects ambiguous fields, wrong action fences, malformed identities and unsafe destinations', () => {
  const ctaId = createId();
  const inverse = { ...proposal, action: 'restore' as const, ctaId, cta: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: source };
  for (const value of [
    { ...proposal, extra: true }, { ...proposal, [Symbol('alias')]: true }, { ...proposal, guideId: null },
    { ...proposal, generation: 0 }, { ...proposal, generation: 1e9 }, { ...proposal, generation: 1e9 + 1 }, { ...proposal, expectedRevision: 0 },
    { ...proposal, expectedRevision: 1.5 }, { ...proposal, sourceOperationId: source }, { ...proposal, expectedOperationId: source },
    { ...proposal, ctaId }, { ...proposal, cta: null }, { ...proposal, action: 'delete', ctaId },
    { ...inverse, expectedRevision: 3 }, { ...inverse, sourceOperationId: null }, { ...inverse, expectedOperationId: 'bad' },
    { ...inverse, cta: input }, { ...inverse, ctaId: null }, { ...proposal, action: 'save' },
    { ...proposal, cta: { ...input, style: 'arbitrary-css' } }, { ...proposal, cta: { ...input, rect: { ...input.rect, width: 1 } } },
    { ...proposal, cta: { ...input, title: ' ' } }, { ...proposal, cta: { ...input, accessibleText: ' ' } },
    { ...proposal, cta: { ...input, destination: { type: 'url', url: 'javascript:alert(1)' } } },
    { ...proposal, cta: { ...input, destination: { type: 'url', url: 'https://user:password@example.test/' } } },
    { ...proposal, cta: { ...input, body: '' } },
  ]) expect(() => canonicalDemoCtaProposal(value as never)).toThrow();
  for (const value of [
    { screenId: placement.screenId, previousGuideId: null, nextGuideId: null },
    { ...placement, extra: null }, { ...placement, [Symbol('alias')]: null },
    { ...placement, previousOverlayId: ctaId, nextOverlayId: ctaId },
    { ...placement, nextOverlayId: 'bad' }, { ...placement, screenId: 'bad' },
  ]) expect(() => validateDemoCtaPlacement(value)).toThrow();
});

test('neutral CTA adjacency preserves retained mixed order and rejects hidden-parent or stale gaps without mutation', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600,
      instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .4, y: .5 } }]).state);
    const read = () => decodeDraft(Y.encodeStateAsUpdate(doc));
    const draft = read(); if (draft.kind !== 'demo') throw Error();
    const screen = draft.chapters[0]!.screens[0]!, id = createId();
    const gap = { screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null };
    createDemoCta(doc, id, input, gap, {});
    removeDemoCta(doc, id, gap, {});
    const hidden = Y.encodeStateAsUpdate(doc);
    expect(() => restoreDemoCta(doc, id, { ...gap, previousOverlayId: null }, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(hidden);
    restoreDemoCta(doc, id, gap, {});
    const restored = read(); if (restored.kind !== 'demo') throw Error();
    expect(restored.chapters[0]!.screens[0]!.overlays.map(o => o.id)).toEqual([screen.overlays[0]!.id, id]);
    const root = doc.getMap('draft');
    (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screen.id)!.set('deleted', true);
    const chapter = (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(draft.chapters[0]!.id)!;
    (chapter.get('screenOrder') as Y.Array<string>).delete(0, 1);
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => createDemoCta(doc, createId(), input, gap, {})).toThrow();
    expect(() => removeDemoCta(doc, id, gap, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});
