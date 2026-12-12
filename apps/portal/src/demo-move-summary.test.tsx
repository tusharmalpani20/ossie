import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, createId, demoScreenMoveConsequences, demoScreenPlacement, previewDemoScreenMove, type DemoDraft } from '@ossie/shared';
import { DemoMoveSummary } from './DemoMoveSummary';

test('move review summarizes changed links by screen without repeating long instructions', () => {
  const draft = buildCaptureDraft('demo', 'Sales order tour', '', [1, 2, 3, 4].map(index => ({
    assetId: createId(), width: 800, height: 600, instruction: `Screen ${index}`,
    altText: 'Synthetic order screen', sourceUrl: null, click: { x: .5, y: .5 },
  }))).canonical as DemoDraft;
  const { id: chapterId, screens } = draft.chapters[0]!;
  const screenId = screens[1]!.id;
  const move = { screenId, from: demoScreenPlacement(draft, screenId),
    to: { chapterId, previousScreenId: screens[2]!.id, nextScreenId: screens[3]!.id } };
  screens[0]!.overlays[0]!.title = 'This long guide title is not needed in the summary';
  const html = renderToStaticMarkup(<DemoMoveSummary draft={previewDemoScreenMove(draft, move)} changes={demoScreenMoveConsequences(draft, move)} />);
  expect(html).toContain('<summary>3 links change</summary>');
  expect(html).toContain('Next → 2. Screen 3');
  expect(html).not.toContain('long guide title');
});
