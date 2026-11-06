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
