import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft } from '@ossie/shared';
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
  expect(html).toContain('Chapter');
  expect(html).not.toContain('Screen 1 of 1 · Draft');
});

test('public and historical playback retain their existing layout even if the private flag is supplied', () => {
  for (const mode of [{ context: 'public-link' as const }, { historical: true }]) {
    const html = renderToStaticMarkup(<DemoPlayback {...props} {...mode} focusedPreview />);
    expect(html).not.toContain('class="demo-preview-focused"');
    expect(html).toContain('Chapter navigation');
    expect(html).toContain('Previous</button>');
  }
});
