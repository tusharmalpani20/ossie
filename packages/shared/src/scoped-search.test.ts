import { expect, test } from 'bun:test';
import { validateScopedSearchResult, type ScopedSearchResult } from './scoped-search';
const scopeId = '01M4JC6X0P243BNZYN6NB39FVV', contentId = '01M4JC6X0P243BNZYN6NB39FVW';
const result = { scope: 'project', scopeId, query: 'invoice', page: 1, pageSize: 25, total: 1, items: [{ id: contentId, kind: 'document', title: 'Invoice', projectId: scopeId, projectName: 'Orders', snippet: 'Process invoices' }] } satisfies ScopedSearchResult;
test('Scoped search response validation binds the current query and scope and rejects cross-Project or incoherent results', () => {
  expect(validateScopedSearchResult(result, 'project', scopeId, 'invoice')).toEqual(result);
  expect(validateScopedSearchResult(result, 'project', scopeId, 'other query')).toBeNull();
  expect(validateScopedSearchResult(result, 'organization', scopeId, 'invoice')).toBeNull();
  for (const changed of [{ ...result, items: [{ ...result.items[0], projectId: contentId }] }, { ...result, total: 2 }, { ...result, page: 2 }, { ...result, pageSize: 100 },
    { ...result, items: [{ ...result.items[0], kind: 'project', id: scopeId }] }, { ...result, items: [{ ...result.items[0], snippet: 'x'.repeat(241) }] },
    { ...result, total: 2, items: [result.items[0], result.items[0]] }]) expect(validateScopedSearchResult(changed, 'project', scopeId, 'invoice')).toBeNull();
});
