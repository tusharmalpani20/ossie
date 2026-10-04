import { expect, test } from 'bun:test';
import * as shared from './index';
const id = '01K6M000000000000000000001', other = '01K6M000000000000000000002';
const proposal = { linkId: id, revision: 7, name: '  Updated walkthrough  ' };
function link<K extends 'document' | 'demo'>(kind: K, revokedAt: string | null = null) {
  return { id, projectId: id, contentId: id, publicationId: other, kind, name: proposal.name, slug: 'workspace-tour',
    path: { organizationSlug: 'ossie-team', projectSlug: 'product-team', linkSlug: 'workspace-tour' },
    createdAt: '2026-10-04T00:00:00.000Z', createdBy: { id, name: 'Owner' },
    expiresAt: '2026-10-05T00:00:00.000Z', revokedAt, revision: 8 };
}

test('both Rename proposals preserve exact names and canonical Content-bound digest order', () => {
  for (const [validate, canonical] of [
    [shared.validateDocumentLinkRenameProposal, shared.canonicalDocumentLinkRenameProposal],
    [shared.validateDemoLinkRenameProposal, shared.canonicalDemoLinkRenameProposal],
  ] as const) {
    expect(validate(proposal)).toEqual(proposal);
    expect(canonical({ name: proposal.name, revision: proposal.revision, linkId: id, contentId: id })).toBe(JSON.stringify({ contentId: id, ...proposal }));
    expect(canonical({ contentId: other, ...proposal })).not.toBe(canonical({ contentId: id, ...proposal }));
    expect(validate({ ...proposal, name: 'x'.repeat(255), revision: 1e9 }).name.length).toBe(255);
  }
});

test('Rename proposals reject unknown fields, inherited state, malformed IDs and label/revision boundaries', () => {
  for (const validate of [shared.validateDocumentLinkRenameProposal, shared.validateDemoLinkRenameProposal]) {
    for (const changed of [{ kind: 'demo' }, { slug: 'new-path' }, { publicationId: other }, { contentId: id }, { canManage: true },
      { name: '' }, { name: ' \t\n' }, { name: 'x'.repeat(256) }, { name: 'Bad\0name' }, { name: null },
      { revision: 0 }, { revision: -1 }, { revision: 1.5 }, { revision: 1e9 + 1 }, { revision: Infinity }, { revision: '1' },
      { linkId: id.toLowerCase() }, { linkId: '8' + id.slice(1) }, { linkId: '../other' }]) expect(() => validate({ ...proposal, ...changed })).toThrow();
    expect(() => validate({ linkId: id, revision: 1 })).toThrow();
    expect(() => validate(Object.assign(Object.create({ canManage: true }), proposal))).toThrow();
    expect(() => validate(Object.assign(Object.create(null), proposal))).toThrow();
  }
  for (const canonical of [shared.canonicalDocumentLinkRenameProposal, shared.canonicalDemoLinkRenameProposal]) {
    expect(() => canonical({ contentId: id.toLowerCase(), ...proposal })).toThrow();
    expect(() => canonical({ contentId: id, ...proposal, slug: 'other-path' } as never)).toThrow();
  }
});

test('Rename receipts accept historical active/expired and revoked results with their exact fixed kind', () => {
  for (const [kind, validate, status] of [
    ['document', shared.validateDocumentLinkOperation, shared.validateDocumentLinkStatus],
    ['demo', shared.validateDemoLinkOperation, shared.validateDemoLinkStatus],
  ] as const) {
    for (const revokedAt of [null, '2026-10-05T00:00:00.000Z']) {
      const operation = { operationId: '12345678-1234-4123-8123-123456789abc', action: 'rename' as const, link: link(kind, revokedAt) };
      expect<unknown>(validate(operation)).toEqual(operation);
      expect<unknown>(status({ operation })).toEqual({ operation });
      expect(() => validate({ ...operation, link: { ...operation.link, kind: kind === 'demo' ? 'document' : 'demo' } })).toThrow();
      const parsed = validate(operation); parsed.link.path.projectSlug = 'edited-copy';
      expect(operation.link.path.projectSlug).toBe('product-team');
    }
  }
});

test('Rename cannot broaden legacy receipt orientation or accept unsupported actions', () => {
  for (const [kind, validate] of [['document', shared.validateDocumentLinkOperation], ['demo', shared.validateDemoLinkOperation]] as const) {
    const original = link(kind), operationId = '12345678-1234-4123-8123-123456789abc';
    expect(validate({ operationId, action: 'create', link: { ...original, revision: 1 } }).action).toBe('create');
    expect(validate({ operationId, action: 'revoke', link: { ...original, revision: 2, revokedAt: original.expiresAt } }).action).toBe('revoke');
    for (const bad of [{ operationId, action: 'rename', link: { ...original, revision: 1 } },
      { operationId, action: 'create', link: original }, { operationId, action: 'revoke', link: original },
      { operationId, action: 'create', link: { ...original, revision: 1, revokedAt: original.expiresAt } },
      { operationId, action: 'revoke', link: { ...original, revision: 1, revokedAt: original.expiresAt } },
      { operationId, action: 'duplicate', link: original }, { operationId, action: 'rename', link: original, actorId: id }]) expect(() => validate(bad)).toThrow();
  }
});
