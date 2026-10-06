import { expect, test } from 'bun:test';
import { buildCaptureDraft, createDemoHighlight, createId, decodeDraft } from '@ossie/shared';
import * as Y from 'yjs';
import { demoReplacementOverlaySummary } from './demo-screen-replacements';

test('Screen replacement summaries name removed/restored Highlights without changing legacy counts', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Review', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Screenshot', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const initial = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (initial.kind !== 'demo') throw Error('Expected Demo');
    const original = initial.chapters[0]!.screens[0]!;
    createDemoHighlight(doc, createId(), { title: 'Target', tooltip: '', rect: { x: .1, y: .2, width: .3, height: .4 }, style: 'outline', intensity: 'medium', color: 'highlight' }, { screenId: original.id, previousOverlayId: original.overlays[0]!.id, nextOverlayId: null }, {});
    const updated = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (updated.kind !== 'demo') throw Error('Expected Demo');
    const mixed = updated.chapters[0]!.screens[0]!;
    expect(demoReplacementOverlaySummary(mixed, original)).toEqual({ guidesRemoved: 0, guidesRestored: 0, keepGuides: false, highlightsRemoved: 1 });
    expect(demoReplacementOverlaySummary(original, mixed)).toEqual({ guidesRemoved: 0, guidesRestored: 0, keepGuides: false, highlightsRestored: 1 });
    expect(demoReplacementOverlaySummary(original, original)).toEqual({ guidesRemoved: 0, guidesRestored: 0, keepGuides: true });
    expect(mixed.overlays).toHaveLength(2);
  } finally { doc.destroy(); }
});
