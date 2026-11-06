import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createId, initialDemoCard } from '@ossie/shared';
import { DemoCardStage } from './DemoCardStage';

const url = 'https://example.test/workspace?from=welcome&view=team';
function card() {
  return initialDemoCard(createId(), createId(), {
    cardKind: 'welcome', title: 'Explore your workspace',
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Your private workspace is ready.' }] }] },
    action: { title: 'Open workspace', accessibleText: 'Open the team workspace', style: 'primary', destination: { type: 'url', url } },
  });
}
const playback = { onActivate: () => {}, onSelect: () => {}, externalUrl: () => url };

test('outbound card playback discloses the literal URL and new tab in visible copy and its action name', () => {
  const html = renderToStaticMarkup(<DemoCardStage screen={card()} playback={playback} />);
  expect(html).toContain('External destination · Opens a new tab');
  expect(html).toContain('Destination:');
  expect(html).toContain('https://example.test/workspace?from=welcome&amp;view=team');
  expect(html).toContain('aria-label="Open the team workspace · Opens a new tab"');
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain('referrerPolicy="no-referrer"');
});

test('a not-ready outbound card still discloses its destination but cannot navigate', () => {
  const html = renderToStaticMarkup(<DemoCardStage screen={card()} playback={playback} disabled />);
  expect(html).toContain('External destination · Opens a new tab');
  expect(html).not.toContain('href=');
  expect(html).toContain('aria-disabled="true"');
});

test('retained card reviews and internal playback do not invent an outbound link', () => {
  const screen = card();
  for (const html of [
    renderToStaticMarkup(<DemoCardStage screen={screen} />),
    renderToStaticMarkup(<DemoCardStage screen={screen} playback={{ ...playback, externalUrl: () => null }} />),
  ]) {
    expect(html).not.toContain('External destination');
    expect(html).not.toContain('Opens a new tab');
    expect(html).not.toContain('<a');
  }
});


test('card editor replaces the read-only title and body with a single inline owner', () => {
  const screen = card();
  const html = renderToStaticMarkup(<DemoCardStage screen={screen} editor={{
    title: <input aria-label="Screen title" defaultValue={screen.title} />,
    body: <textarea aria-label="Card body" defaultValue="## Editable Markdown" />,
  }} onSelectGuide={() => {}} />);
  expect(html.match(/aria-label="Screen title"/g)).toHaveLength(1);
  expect(html.match(/aria-label="Card body"/g)).toHaveLength(1);
  expect(html).toContain('## Editable Markdown');
  expect(html).not.toContain('Your private workspace is ready.');
  expect(html).not.toContain('<h2');
});
