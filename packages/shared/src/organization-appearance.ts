/** Wire IDs only; names, fonts and visual registration belong to packages/ui. */
export const appearancePresetIds = [
  'ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current',
] as const;
export const appearanceFontPairIds = appearancePresetIds;
export type AppearancePresetId = typeof appearancePresetIds[number];
export type AppearanceFontPairId = typeof appearanceFontPairIds[number];
export type AppearanceChoice = { preset: AppearancePresetId; fontPair: AppearanceFontPairId };
type AppearanceActor = { id: string; name: string };
export type SavedAppearanceChoice = AppearanceChoice & { savedAt: string; savedBy: AppearanceActor | null };
export type OrganizationAppearance = {
  organization: { id: string; name: string; slug: string };
  canManage: boolean;
  revision: number;
  internal: SavedAppearanceChoice;
  publication: SavedAppearanceChoice;
};
export type AppearanceProposal = {
  expectedRevision: number;
  internal: AppearanceChoice;
  publication: AppearanceChoice;
};
export type AppearanceOperationReceipt = {
  operationId: string;
  organizationId: string;
  actor: AppearanceActor;
  proposal: AppearanceProposal;
  proposalDigest: string;
  changed: boolean;
  revision: number;
  internal: SavedAppearanceChoice;
  publication: SavedAppearanceChoice;
  committedAt: string;
  auditId: string | null;
};

function exact(value: unknown, keys: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const ownKeys = Reflect.ownKeys(value);
  return ownKeys.length === keys.length && ownKeys.every(key => typeof key === 'string' && keys.includes(key))
    ? value as Record<string, unknown> : null;
}
function id(value: unknown): value is string {
  return typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}
function label(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 120
    && !!value.trim() && !value.includes('\0');
}
function revision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}
function timestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
function actor(value: unknown): AppearanceActor | null {
  const object = exact(value, ['id', 'name']);
  return object && id(object.id) && label(object.name) ? { id: object.id, name: object.name } : null;
}

export function validateAppearanceChoice(value: unknown): AppearanceChoice | null {
  const object = exact(value, ['preset', 'fontPair']);
  if (!object || !appearancePresetIds.includes(object.preset as AppearancePresetId)
    || !appearanceFontPairIds.includes(object.fontPair as AppearanceFontPairId)) return null;
  return { preset: object.preset as AppearancePresetId, fontPair: object.fontPair as AppearanceFontPairId };
}
function savedChoice(value: unknown): SavedAppearanceChoice | null {
  const object = exact(value, ['preset', 'fontPair', 'savedAt', 'savedBy']);
  if (!object || !timestamp(object.savedAt)) return null;
  const choice = validateAppearanceChoice({ preset: object.preset, fontPair: object.fontPair });
  const savedBy = object.savedBy === null ? null : actor(object.savedBy);
  if (!choice || object.savedBy !== null && !savedBy) return null;
  return { ...choice, savedAt: object.savedAt, savedBy };
}

/** Unattributed defaults are valid; management permission comes only from canManage. */
export function validateOrganizationAppearance(value: unknown): OrganizationAppearance | null {
  const object = exact(value, ['organization', 'canManage', 'revision', 'internal', 'publication']);
  if (!object || typeof object.canManage !== 'boolean' || !revision(object.revision)) return null;
  const organization = exact(object.organization, ['id', 'name', 'slug']);
  if (!organization || !id(organization.id) || !label(organization.name)
    || typeof organization.slug !== 'string' || organization.slug.length < 2 || organization.slug.length > 63
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(organization.slug)) return null;
  const internal = savedChoice(object.internal), publication = savedChoice(object.publication);
  if (!internal || !publication) return null;
  return {
    organization: { id: organization.id, name: organization.name, slug: organization.slug },
    canManage: object.canManage, revision: object.revision, internal, publication,
  };
}
export function validateAppearanceProposal(value: unknown): AppearanceProposal | null {
  const object = exact(value, ['expectedRevision', 'internal', 'publication']);
  if (!object || !revision(object.expectedRevision)) return null;
  const internal = validateAppearanceChoice(object.internal), publication = validateAppearanceChoice(object.publication);
  return internal && publication ? { expectedRevision: object.expectedRevision, internal, publication } : null;
}

/** SHA calculation stays at the transport boundary; this freezes validated key order. */
export function canonicalAppearanceProposal(value: unknown): string {
  const proposal = validateAppearanceProposal(value);
  if (!proposal) throw new Error('The appearance proposal could not be confirmed.');
  return JSON.stringify(proposal);
}

export function validateAppearanceOperationReceipt(value: unknown): AppearanceOperationReceipt | null {
  const object = exact(value, [
    'operationId', 'organizationId', 'actor', 'proposal', 'proposalDigest', 'changed', 'revision',
    'internal', 'publication', 'committedAt', 'auditId',
  ]);
  if (!object || typeof object.operationId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(object.operationId)
    || !id(object.organizationId) || typeof object.proposalDigest !== 'string'
    || !/^[0-9a-f]{64}$/.test(object.proposalDigest) || typeof object.changed !== 'boolean'
    || !revision(object.revision) || !timestamp(object.committedAt)
    || object.auditId !== null && !id(object.auditId)) return null;
  const recordedActor = actor(object.actor), proposal = validateAppearanceProposal(object.proposal);
  const internal = savedChoice(object.internal), publication = savedChoice(object.publication);
  if (!recordedActor || !proposal || !internal || !publication
    || object.revision !== proposal.expectedRevision + (object.changed ? 1 : 0)
    || object.changed !== (object.auditId !== null)
    || internal.preset !== proposal.internal.preset || internal.fontPair !== proposal.internal.fontPair
    || publication.preset !== proposal.publication.preset || publication.fontPair !== proposal.publication.fontPair
    || internal.savedAt > object.committedAt || publication.savedAt > object.committedAt) return null;
  // A meaningful change must attribute at least one saved scope to this commit.
  // Retained scopes and no-op outcomes keep their original attribution.
  if (object.changed && ![internal, publication].some(scope => scope.savedAt === object.committedAt
    && scope.savedBy?.id === recordedActor.id && scope.savedBy.name === recordedActor.name)) return null;
  return {
    operationId: object.operationId, organizationId: object.organizationId, actor: recordedActor,
    proposal, proposalDigest: object.proposalDigest, changed: object.changed, revision: object.revision,
    internal, publication, committedAt: object.committedAt, auditId: object.auditId as string | null,
  };
}
