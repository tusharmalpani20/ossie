import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, createId, demoScreenMoveConsequences, demoScreenPlacement, previewDemoScreenMove, type DemoDraft } from '@ossie/shared';
import { DemoMoveSummary, moveFeedback } from './DemoMoveSummary';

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
  expect(moveFeedback(demoScreenMoveConsequences(draft, move))).toBe('3 links changed. Use Undo to restore the order.');
  expect(html).toContain('<summary>3 links change</summary>');
  expect(html).toContain('Next → 2. Screen 3');
  expect(html).not.toContain('long guide title');
});

test('moving a noninteractive screen into the route reports a lost Finish and a way back', () => {
  const draft = buildCaptureDraft('demo', 'Transfer', '', [1, 2, 3].map(index => ({
    assetId: createId(), width: 800, height: 600, instruction: `Screen ${index}`,
    altText: 'Synthetic screen', sourceUrl: null, click: { x: .5, y: .5 },
  }))).canonical as DemoDraft;
  const { id: chapterId, screens } = draft.chapters[0]!;
  const finish = screens[1]!.overlays[0]!;
  if (finish.type !== 'guide') throw Error('Expected a Guide');
  finish.destination = { type: 'finish' };
  screens[2]!.overlays = [];
  const screenId = screens[2]!.id;
  const changes = demoScreenMoveConsequences(draft, { screenId, from: demoScreenPlacement(draft, screenId),
    to: { chapterId, previousScreenId: screens[0]!.id, nextScreenId: screens[1]!.id } });
  expect(moveFeedback(changes)).toContain('Viewers can no longer reach Finish. Use Undo');
});
