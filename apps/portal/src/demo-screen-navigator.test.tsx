import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, createId, type DemoDraft } from '@ossie/shared';
import { DemoScreenNavigator } from './DemoScreenNavigator';

function fixture() {
  const draft = buildCaptureDraft('demo', 'Sales order tour', '', [1, 2, 3].map(index => ({
    assetId: createId(), width: 800, height: 600, instruction: `Order screen ${index}`,
    altText: 'Synthetic order screen', sourceUrl: null, click: { x: .5, y: .5 },
  }))).canonical as DemoDraft;
  const screens = draft.chapters[0]!.screens;
  draft.chapters = [{ id: createId(), title: 'Find an order', screens: screens.slice(0, 1) },
    { id: createId(), title: 'Review the order', screens: screens.slice(1) }];
  return draft;
}
function render(draft: DemoDraft, selectedScreenId?: string, disabled = false) {
  return renderToStaticMarkup(<DemoScreenNavigator draft={draft} projectId="private-project" selectedScreenId={selectedScreenId}
    onSelect={() => {}} onMediaFailure={async () => false} disabled={disabled} />);
}

test('screen navigation opens the selected chapter and preserves numbering across chapters', () => {
  const draft = fixture();
  const html = render(draft, draft.chapters[1]!.screens[1]!.id);
  expect(html).toContain('aria-label="Screens in Review the order"');
  expect(html).toContain('aria-label="Screen 2: Order screen 2"');
  expect(html).toContain('aria-label="Screen 3: Order screen 3" aria-current="true"');
  expect(html).not.toContain('aria-label="Screen 1:');
  expect(html).toContain('aria-label="Hide screen thumbnails"');
});

test('navigator thumbnails stay on protected media routes and paused selection is disabled', () => {
  const draft = fixture(), screen = draft.chapters[0]!.screens[0]!;
  const html = render(draft, screen.id, true);
  expect(html).toContain(`/api/projects/private-project/media/${'assetId' in screen ? screen.assetId : ''}/thumbnail?outlineRetry=0`);
  expect(html).toContain('loading="lazy"');
  const screenButton = html.match(/<button[^>]+aria-label="Screen 1: Order screen 1"[^>]*>/)?.[0];
  expect(screenButton).toContain('disabled');
  expect(html).not.toContain('/api/public/');
});

test('an empty chapter stays navigable without inventing screens or broken image requests', () => {
  const draft = fixture();
  draft.chapters[0]!.screens = [];
  const html = render(draft);
  expect(html).toContain('No screens in this chapter yet.');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('aria-label="Screen ');
});
