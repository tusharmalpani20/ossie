import { expect, test } from 'bun:test';
import {
  appearancePresetIds, appearanceFontPairIds, canonicalAppearanceProposal,
  validateAppearanceChoice, validateAppearanceProposal,
  validateOrganizationAppearance, validateAppearanceOperationReceipt,
} from './organization-appearance';

const organizationId = '01M42KX1QWGDZ4426A3XNFS4BW';
const actor = { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Organization Admin' };
const internal = { preset: 'midnight-signal', fontPair: 'atelier' } as const;
const publication = { preset: 'confetti', fontPair: 'quiet-current' } as const;
const proposal = { expectedRevision: 3, internal, publication };
const savedAt = '2026-10-04T00:00:00.000Z';
const savedInternal = { ...internal, savedAt, savedBy: actor };
const savedPublication = { ...publication, savedAt, savedBy: null };
const read = {
  organization: { id: organizationId, name: 'Research team', slug: 'research-team' },
  canManage: true, revision: 4, internal: savedInternal, publication: savedPublication,
};
const receipt = {
  operationId: 'd94a39a6-438c-49ea-8b15-6b115379d943', organizationId, actor,
  proposal, proposalDigest: 'a'.repeat(64), changed: true, revision: 4,
  internal: { ...savedInternal, savedAt: '2026-10-04T00:00:01.000Z' }, publication: savedPublication,
  committedAt: '2026-10-04T00:00:01.000Z', auditId: '01M42KX1YAJFA2YDJ5KA94KB70',
};

test('approved whole font pairs are independent of all six presets', () => {
  expect(appearancePresetIds).toHaveLength(6);
  expect(appearanceFontPairIds).toHaveLength(6);
  for (const preset of appearancePresetIds) {
    for (const fontPair of appearanceFontPairIds) {
      expect(validateAppearanceChoice({ preset, fontPair })).toEqual({ preset, fontPair });
    }
  }
  for (const bad of [
    { ...internal, preset: 'custom' }, { ...internal, fontPair: 'uploaded' },
    { ...internal, bodyFont: 'Arial' }, { preset: internal.preset },
    Object.create(internal), Object.assign(Object.create(null), internal), [], null,
  ]) expect(validateAppearanceChoice(bad)).toBeNull();
});

test('saved reads require exact Organization metadata without inferring permission from attribution', () => {
  expect(validateOrganizationAppearance(read)).toEqual(read);
  expect(validateOrganizationAppearance({ ...read, canManage: false })).not.toBeNull();
  expect(validateOrganizationAppearance({
    ...read, internal: { ...savedInternal, savedAt: '9999-12-31T23:59:59.999Z' },
  })).not.toBeNull();
  const bad = [
    { ...read, organization: { ...read.organization, id: 'foreign' } },
    { ...read, organization: { ...read.organization, name: ' ' } },
    { ...read, organization: { ...read.organization, name: 'x'.repeat(121) } },
    { ...read, organization: { ...read.organization, slug: 'Research--team' } },
    { ...read, organization: { ...read.organization, role: 'admin' } },
    { ...read, canManage: 'true' }, { ...read, revision: Number.MAX_SAFE_INTEGER + 1 },
    { ...read, internal: { ...savedInternal, savedAt: '2026-02-30T00:00:00.000Z' } },
    { ...read, internal: { ...savedInternal, savedAt: '2026-10-04T00:00:00Z' } },
    { ...read, internal: { ...savedInternal, savedAt: '+010000-01-01T00:00:00.000Z' } },
    { ...read, internal: { ...savedInternal, savedBy: { ...actor, name: '\0' } } },
    { ...read, internal: { ...savedInternal, savedBy: { ...actor, email: 'private@example.test' } } },
    { ...read, publication: { ...savedPublication, savedBy: undefined } },
    { ...read, userId: actor.id }, Object.create(read),
  ];
  for (const value of bad) expect(validateOrganizationAppearance(value)).toBeNull();
});

test('canonical proposals freeze both independent choices and reviewed revision in stable order', () => {
  expect(validateAppearanceProposal(proposal)).toEqual(proposal);
  const canonical = `{"expectedRevision":3,"internal":{"preset":"midnight-signal","fontPair":"atelier"},"publication":{"preset":"confetti","fontPair":"quiet-current"}}`;
  expect(canonicalAppearanceProposal({ publication, internal: { fontPair: 'atelier', preset: 'midnight-signal' }, expectedRevision: 3 })).toBe(canonical);
  expect(canonicalAppearanceProposal({ ...proposal, publication: { ...publication, fontPair: 'confetti' } })).not.toBe(canonical);
  for (const value of [
    { ...proposal, expectedRevision: 0 }, { ...proposal, expectedRevision: 1.5 },
    { ...proposal, expectedRevision: Number.MAX_SAFE_INTEGER + 1 },
    { ...proposal, organizationId }, { ...proposal, publication: { ...publication, themeCss: 'body{}' } },
    Object.create(proposal),
  ]) {
    expect(validateAppearanceProposal(value)).toBeNull();
    expect(() => canonicalAppearanceProposal(value)).toThrow();
  }
});

test('operation receipts bind saved choices, safe revision, meaningful Audit and commit time', () => {
  expect(validateAppearanceOperationReceipt(receipt)).toEqual(receipt);
  expect(validateAppearanceOperationReceipt({ ...receipt, changed: false, revision: 3, auditId: null })).not.toBeNull();
  expect(validateAppearanceOperationReceipt({
    ...receipt, changed: false, auditId: null, revision: Number.MAX_SAFE_INTEGER,
    proposal: { ...proposal, expectedRevision: Number.MAX_SAFE_INTEGER },
  })).not.toBeNull();
  const bad = [
    { ...receipt, operationId: receipt.operationId.toUpperCase() },
    { ...receipt, operationId: 'd94a39a6-438c-49ea-8b15-6b115379d943-extra' },
    { ...receipt, organizationId: 'not-an-organization' },
    { ...receipt, actor: { ...actor, name: ' ' } },
    { ...receipt, proposalDigest: 'A'.repeat(64) },
    { ...receipt, proposalDigest: 'a'.repeat(63) },
    { ...receipt, internal: { ...savedInternal, fontPair: 'midnight-signal' } },
    { ...receipt, publication: { ...savedPublication, preset: 'ossie-pop' } },
    { ...receipt, revision: 3 }, { ...receipt, changed: false },
    { ...receipt, changed: false, revision: 3 }, { ...receipt, auditId: null },
    { ...receipt, internal: { ...savedInternal, savedAt: '2026-10-04T00:00:02.000Z' } },
    { ...receipt, internal: savedInternal },
    { ...receipt, internal: { ...receipt.internal, savedBy: null } },
    { ...receipt, internal: { ...receipt.internal, savedBy: { ...actor, id: organizationId } } },
    { ...receipt, internal: { ...receipt.internal, savedBy: { ...actor, name: 'Another Admin' } } },
    { ...receipt, committedAt: '2026-10-04T00:00:01Z' },
    { ...receipt, proposal: { ...proposal, expectedRevision: Number.MAX_SAFE_INTEGER }, revision: Number.MAX_SAFE_INTEGER },
    { ...receipt, privateSession: 'hidden' }, Object.create(receipt),
  ];
  for (const value of bad) expect(validateAppearanceOperationReceipt(value)).toBeNull();
});
