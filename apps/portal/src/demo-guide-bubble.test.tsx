import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DemoGuide } from '@ossie/shared';
import { DemoGuideBubble } from './DemoGuideBubble';

// Desktop hides the secondary prose view, so the anchored instruction must
// render Markdown itself rather than relying on the mobile fallback.
test('anchored Guide instructions render Markdown without executing embedded HTML', () => {
  const guide: DemoGuide = { id: 'guide', type: 'guide', trigger: 'click', enabled: true, title: 'Check order',
    accessibleText: 'Check order', body: '**Review** the *customer*.\n\n<script>alert(1)</script>',
    point: { x: .5, y: .5 }, destination: { type: 'next' } };
  const html = renderToStaticMarkup(<DemoGuideBubble guide={guide} point={guide.point}
    appearance={{ placement: 'auto', pointerVisible: true }} proposed={false} onFit={() => {}} />);
  expect(html).toContain('<strong>Review</strong>');
  expect(html).toContain('<em>customer</em>');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('**Review**');
});

test('Guide editing exposes named settings and dismissal actions without adding them to playback', () => {
  const guide: DemoGuide = { id: 'guide', type: 'guide', trigger: 'click', enabled: true, title: 'Check order',
    accessibleText: 'Check order', body: 'Review the customer.', point: { x: .5, y: .5 }, destination: { type: 'next' } };
  const props = { guide, point: guide.point, appearance: { placement: 'auto' as const, pointerVisible: true }, proposed: false, onFit: () => {} };
  const editing = renderToStaticMarkup(<DemoGuideBubble {...props} editor={<input aria-label="Guide title" />} onSettings={() => {}} onDismiss={() => {}} />);
  expect(editing).toContain('aria-label="Guide settings"');
  expect(editing).toContain('aria-label="Close Guide"');
  const playback = renderToStaticMarkup(<DemoGuideBubble {...props} />);
  expect(playback).not.toContain('aria-label="Close Guide"');
  expect(playback).not.toContain('aria-label="Guide settings"');
});

test('author controls offer independent placement and a contextual delete only while editable', () => {
  const guide: DemoGuide = { id: 'guide', type: 'guide', trigger: 'click', enabled: true, title: 'Check order',
    accessibleText: 'Check order', body: '', point: { x: .5, y: .5 }, destination: { type: 'next' } };
  const props = { guide, point: guide.point, appearance: { placement: 'auto' as const, pointerVisible: true },
    proposed: false, onFit: () => {}, onPlaceBubble: () => {}, onDelete: () => {} };
  const edit = renderToStaticMarkup(<DemoGuideBubble {...props} editor={<input />} />);
  expect(edit).toContain('aria-label="Delete Guide"');
  expect(edit).toContain('demo-guide-grip');
  expect(edit).toContain('Next screen');
  expect(renderToStaticMarkup(<DemoGuideBubble {...props} editor={<input />} disabled />)).not.toContain('demo-guide-grip');
  const viewer = renderToStaticMarkup(<DemoGuideBubble {...props} />);
  expect(viewer).not.toContain('demo-guide-grip');
  expect(viewer).not.toContain('Delete Guide');
});
