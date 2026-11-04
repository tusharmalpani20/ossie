import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentEditorPeople } from './DocumentEditorPresence';

test('connected editor badges represent accounts, combining tabs without merging namesakes', () => {
  const html = renderToStaticMarkup(<DocumentEditorPeople connected people={[
    { id: 'account-a', name: 'Same Name', field: null },
    { id: 'account-a', name: 'Same Name', field: 'body:step' },
    { id: 'account-b', name: 'Same Name', field: null },
  ]} />);
  expect(html.match(/class="draft-editor-person"/g)).toHaveLength(2);
  expect(html).toContain('aria-label="Same Name · editing"');
  expect(html).toContain('aria-label="Same Name · connected"');
});
