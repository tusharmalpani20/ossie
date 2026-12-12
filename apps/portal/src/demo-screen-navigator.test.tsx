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
    actions={{ onDetails() {}, onDuplicate() {}, onDeleteScreen() {}, onMoveScreen() {}, onAddChapter() {}, onMoveChapter() {}, onDeleteChapter() {} }}
    insertionDisabled={disabled} onInsert={() => {}} scopeKey="test-room" onGestureStart={() => true} onMove={async () => {}} onSelect={() => {}} onMediaFailure={async () => false} disabled={disabled} />);
}

test('screen navigation opens with the selected chapter and an on-demand strip', () => {
  const draft = fixture();
  const html = render(draft, draft.chapters[1]!.screens[1]!.id);
  expect(html).toContain('Review the order');
  expect(html).toContain('2 screens');
  expect(html).toContain('aria-label="Show screen thumbnails"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('<img');
});

test('Chapter selection is disabled only while editing is paused', () => {
  const draft = fixture(), screen = draft.chapters[0]!.screens[0]!;
  for (const paused of [false, true]) {
    const html = render(draft, screen.id, paused);
    const chapter = html.match(/<button\b[^>]*role="combobox"[^>]*>/)?.[0];
    expect(chapter).toBeDefined();
    expect(chapter!.includes(' disabled=""')).toBe(paused);
  }
});

test('an empty chapter stays navigable without inventing screen or media requests', () => {
  const draft = fixture();
  draft.chapters[0]!.screens = [];
  const html = render(draft);
  expect(html).toContain('0 screens');
  expect(html).toContain('Find an order');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('aria-label="Screen ');
});

test('desktop rail shows screens immediately and provides every insertion gap', () => {
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = (media: string) => Object.assign(new EventTarget(), { matches: true, media, onchange: null, addListener() {}, removeListener() {} });
  try {
    const draft = fixture(), html = render(draft, draft.chapters[1]!.screens[0]!.id);
    expect(html).toContain('aria-label="Screens in Review the order"');
    expect(html).toContain('aria-label="Screen 2: Order screen 2"');
    expect(html).toContain('aria-label="Screen 3: Order screen 3"');
    expect(html).toContain('aria-label="Add screen at the start"');
    expect(html).toContain('aria-label="Options for Order screen 2"');
    expect(html).toContain('aria-label="Hide screen thumbnails"');
    expect(html).toContain('aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"');
    expect(html).toContain('aria-label="Add screen after screen 2"');
    expect(html).toContain('aria-label="Add screen after screen 3"');
  } finally { globalThis.matchMedia = previous; }
});

test('single chapter keeps actions and count without a redundant picker', () => {
  const draft = fixture();
  draft.chapters.splice(1);
  const html = render(draft);
  expect(html).not.toContain('role="combobox"');
  expect(html).toContain('1 screen');
  expect(html).toContain('aria-label="Manage chapters"');
});
