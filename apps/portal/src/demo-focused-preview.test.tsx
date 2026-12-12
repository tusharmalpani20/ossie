import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, type DemoTextNote } from '@ossie/shared';
import { DemoPlaybackTextNotes } from './DemoPlaybackTextNotes';
import { DemoPlayback } from './DemoPlayback';

const capture = buildCaptureDraft('demo', 'Example', '', [{
  assetId: '01ARZ3NDEKTSV4RRFFQ69G5FAW', width: 800, height: 600,
  instruction: 'Choose the order', altText: 'Orders screen', sourceUrl: null,
  click: { x: .2, y: .3 },
}]);
if (capture.canonical.kind !== 'demo') throw Error('Expected Demo');
const draft = capture.canonical;
const props = { draft, projectId: 'owned', snapshotKey: 'saved', verified: false, onClose() {}, onFailure: async () => false };

test('focused private preview retains named keyboard controls and cannot advance unconfirmed playback', () => {
  const html = renderToStaticMarkup(<DemoPlayback {...props} focusedPreview />);
  expect(html).toContain('class="demo-preview-focused"');
  expect(html).toContain('aria-label="Previous"');
  expect(html).toContain('aria-label="Finish Demo"');
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Finish Demo"/);
  expect(html).not.toContain('id="demo-preview-chapter"');
  expect(html).not.toContain('Screen 1 of 1 · Draft');
});

test('shared and saved Demo viewers use the same focused controls without bypassing availability', () => {
  for (const context of ['public-link', 'review', 'publication'] as const) {
    const html = renderToStaticMarkup(<DemoPlayback {...props} context={context} focusedPreview hideIdentity />);
    expect(html).toContain('class="demo-preview-focused"');
    expect(html).toContain('aria-label="Previous"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Finish Demo"/);
    expect(html).not.toContain('<h1');
    expect(html).not.toContain('id="demo-preview-chapter"');
  }
});

test('historical playback keeps its read-only record context', () => {
  const html = renderToStaticMarkup(<DemoPlayback {...props} historical focusedPreview />);
  expect(html).not.toContain('class="demo-preview-focused"');
  expect(html).toContain('Chapter navigation');
  expect(html).toContain('Previous</button>');
});

test('focused screen heading includes progress without a second empty title row', () => {
  const html = renderToStaticMarkup(<DemoPlayback {...props} focusedPreview hideIdentity />);
  expect(html).not.toContain('class="demo-preview-title"');
  expect(html).toMatch(/demo-preview-screen-heading[^]*Choose the order<\/h2><span>Screen 1 of 1<\/span><\/div>/);
});

test('focused notes start collapsed while preserving complete readable content', () => {
  const note: DemoTextNote = { id: 'note', type: 'text', title: 'Delivery terms', enabled: true,
    rect: { x: 0, y: 0, width: 1, height: 1 },
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read the entire delivery agreement.' }] }] } };
  const html = renderToStaticMarkup(<DemoPlaybackTextNotes notes={[note]} collapsed />);
  expect(html).toContain('<details class="demo-preview-notes-disclosure"><summary>Notes (1)</summary>');
  expect(html).toContain('Read the entire delivery agreement.');
  expect(html).not.toContain('<details open');
});


test('focused chapter picker precedes the screen and appears only once for multiple chapters', () => {
  const chapters = [...draft.chapters, { ...draft.chapters[0]!, id: 'second', title: 'Second', screens: [] }];
  const html = renderToStaticMarkup(<DemoPlayback {...props} draft={{ ...draft, chapters }} focusedPreview hideIdentity />);
  expect(html.indexOf('demo-preview-chapter-navigation')).toBeLessThan(html.indexOf('demo-preview-screen-heading'));
  expect(html.match(/id="demo-preview-chapter"/g)).toHaveLength(1);
});


test('saved Demo attribution sits once inside browsing navigation', () => {
  const html = renderToStaticMarkup(<DemoPlayback {...props} focusedPreview hideIdentity navigationMetadata={<p>Updated by Sample Author</p>} />);
  const navigation = html.slice(html.indexOf('class="demo-preview-navigation"'));
  expect(navigation).toContain('aria-label="Previous"');
  expect(navigation).toContain('demo-preview-navigation-metadata');
  expect(navigation).toContain('Updated by Sample Author');
  expect(html.match(/Updated by Sample Author/g)).toHaveLength(1);
});
