import type { SQL, TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canonicalAppearanceProposal, validateOrganizationAppearance, validateAppearanceOperationReceipt,
  type AppearanceProposal, type AppearanceOperationReceipt, type OrganizationAppearance, type SavedAppearanceChoice } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';

type Row = { id: string; name: string; slug: string; revision: number; internal_theme: string; publication_theme: string;
  internal_font_pair: string; publication_font_pair: string; internal_appearance_saved_at: Date; publication_appearance_saved_at: Date;
  internal_appearance_actor_id: string | null; publication_appearance_actor_id: string | null;
  internal_appearance_actor_name: string | null; publication_appearance_actor_name: string | null };
type Access = { row: Row; canManage: boolean };
type OperationRow = { organization_id: string; proposal_text: string; proposal_digest: string; receipt_text: string; receipt_digest: string;
  changed: boolean; audit_event_id: string | null };
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const unavailable = () => new ApiError(404, 'This Organization is unavailable.');
const conflict = () => new ApiError(409, 'This appearance operation changed. Check its exact outcome.');
function notAborted(signal: AbortSignal) { if (signal.aborted) throw new ApiError(408, 'The appearance request was interrupted.'); }
async function access(tx: TransactionSQL, auth: Session, organizationId: string, signal: AbortSignal): Promise<Access> {
  notAborted(signal);
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
  const row = (await tx`SELECT id::text,name,slug,appearance_revision::float8 AS revision,internal_theme,publication_theme,
    internal_font_pair,publication_font_pair,internal_appearance_saved_at,publication_appearance_saved_at,
    internal_appearance_actor_id::text,publication_appearance_actor_id::text,internal_appearance_actor_name,publication_appearance_actor_name
    FROM organizations WHERE id=${organizationId} FOR UPDATE`)[0] as Row | undefined;
  await assertCurrentSession(tx, auth); notAborted(signal);
  const membership = (await tx`SELECT role FROM organization_memberships WHERE organization_id=${organizationId}
    AND user_id=${auth.user_id} FOR UPDATE`)[0];
  await assertCurrentSession(tx, auth); notAborted(signal);
  if (!row || !membership) throw unavailable();
  return { row, canManage: membership.role === 'admin' };
}
function appearance({ row, canManage }: Access): OrganizationAppearance {
  const saved = (scope: 'internal' | 'publication') => ({ preset: row[`${scope}_theme`], fontPair: row[`${scope}_font_pair`],
    savedAt: row[`${scope}_appearance_saved_at`].toISOString(), savedBy: row[`${scope}_appearance_actor_id`] === null ? null
      : { id: row[`${scope}_appearance_actor_id`], name: row[`${scope}_appearance_actor_name`] } });
  const dto = validateOrganizationAppearance({ organization: { id: row.id, name: row.name, slug: row.slug }, canManage,
    revision: row.revision, internal: saved('internal'), publication: saved('publication') });
  if (!dto) throw new ApiError(503, 'Organization appearance could not be loaded. Try again.');
  return dto;
}
async function finalAccess(tx: TransactionSQL, auth: Session, organizationId: string, signal: AbortSignal, manage = false) {
  const member = (await tx`SELECT role FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${auth.user_id}`)[0];
  if (!member) throw unavailable();
  if (manage && member.role !== 'admin') throw new ApiError(403, 'Only Organization Admins can save appearance.');
  await assertCurrentSession(tx, auth); notAborted(signal);
}
async function operationLock(tx: TransactionSQL, auth: Session, operationId: string) {
  // Global actor/UUID ownership prevents a request being replayed into another Organization.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:organization-appearance:${operationId}`},0))`;
  await assertCurrentSession(tx, auth);
}
function auditSummary(receipt: AppearanceOperationReceipt, before: { internal: SavedAppearanceChoice; publication: SavedAppearanceChoice }) {
  const changedScopes = (['internal', 'publication'] as const).filter(scope => before[scope].preset !== receipt[scope].preset || before[scope].fontPair !== receipt[scope].fontPair);
  return { operationId: receipt.operationId, proposalDigest: receipt.proposalDigest, expectedRevision: receipt.proposal.expectedRevision,
    revision: receipt.revision, changedScopes, before, after: { internal: receipt.internal, publication: receipt.publication }, committedAt: receipt.committedAt };
}
async function prior(tx: TransactionSQL, auth: Session, org: Access, operationId: string, proposal?: AppearanceProposal) {
  const row = (await tx`SELECT organization_id::text,proposal_text,proposal_digest,receipt_text,receipt_digest,changed,audit_event_id::text
    FROM organization_appearance_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
  if (!row) return null;
  if (row.organization_id !== org.row.id) { if (proposal) throw conflict(); return null; }
  try {
    if (sha(row.proposal_text) !== row.proposal_digest || sha(row.receipt_text) !== row.receipt_digest) throw Error();
    const receipt = validateAppearanceOperationReceipt(JSON.parse(row.receipt_text));
    if (!receipt || receipt.organizationId !== org.row.id || receipt.actor.id !== auth.user_id || receipt.operationId !== operationId
      || canonicalAppearanceProposal(receipt.proposal) !== row.proposal_text || receipt.proposalDigest !== row.proposal_digest
      || receipt.changed !== row.changed || receipt.auditId !== row.audit_event_id
      || proposal && canonicalAppearanceProposal(proposal) !== row.proposal_text) throw Error();
    if (receipt.changed) {
      const event = (await tx`SELECT actor_id::text,organization_id::text,target_id::text,operation,summary,created_at
        FROM audit_events WHERE id=${receipt.auditId}`)[0];
      const before = event?.summary?.before;
      const validated = validateOrganizationAppearance({ organization: { id: org.row.id, name: org.row.name, slug: org.row.slug },
        canManage: false, revision: receipt.proposal.expectedRevision, internal: before?.internal, publication: before?.publication });
      if (!event || !validated || event.actor_id !== receipt.actor.id || event.organization_id !== receipt.organizationId
        || event.target_id !== receipt.organizationId || event.operation !== 'organization.appearance.changed'
        || event.created_at.toISOString() !== receipt.committedAt) throw Error();
      const summary = auditSummary(receipt, { internal: validated.internal, publication: validated.publication });
      if (!summary.changedScopes.length || !isDeepStrictEqual(event.summary, summary)) throw Error();
      for (const scope of ['internal', 'publication'] as const) {
        if (summary.changedScopes.includes(scope) ? receipt[scope].savedAt !== receipt.committedAt
          || !isDeepStrictEqual(receipt[scope].savedBy, receipt.actor) : !isDeepStrictEqual(receipt[scope], validated[scope])) throw Error();
      }
    }
    return receipt;
  } catch { throw conflict(); }
}
export function readOrganizationAppearance(db: SQL, auth: Session, organizationId: string, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    const org = await access(tx, auth, organizationId, signal), dto = appearance(org);
    await finalAccess(tx, auth, organizationId, signal); return dto;
  });
}
export function readAppearanceOperation(db: SQL, auth: Session, organizationId: string, operationId: string, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth, operationId);
    const org = await access(tx, auth, organizationId, signal), receipt = await prior(tx, auth, org, operationId);
    await finalAccess(tx, auth, organizationId, signal); return receipt;
  });
}
export function saveOrganizationAppearance(db: SQL, auth: Session, organizationId: string, operationId: string,
  proposal: AppearanceProposal, signal: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth, operationId);
    const org = await access(tx, auth, organizationId, signal), original = await prior(tx, auth, org, operationId, proposal);
    if (original) { await finalAccess(tx, auth, organizationId, signal); return original; }
    if (!org.canManage) throw new ApiError(403, 'Only Organization Admins can save appearance.');
    const current = appearance(org);
    if (proposal.expectedRevision !== current.revision) throw new ApiError(409, 'Appearance changed. Review the current saved choices.');
    const changedScopes = (['internal', 'publication'] as const).filter(scope => current[scope].preset !== proposal[scope].preset || current[scope].fontPair !== proposal[scope].fontPair);
    const changed = changedScopes.length > 0;
    if (changed && current.revision === Number.MAX_SAFE_INTEGER) throw new ApiError(422, 'Appearance revision cannot advance. Contact the instance operator.');
    const at = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date, committedAt = at.toISOString(), actor = { id: auth.user_id, name: auth.name };
    const saved = (scope: 'internal' | 'publication'): SavedAppearanceChoice => changedScopes.includes(scope)
      ? { ...proposal[scope], savedAt: committedAt, savedBy: actor } : current[scope];
    const internal = saved('internal'), publication = saved('publication');
    const revision = current.revision + (changed ? 1 : 0), proposalText = canonicalAppearanceProposal(proposal), proposalDigest = sha(proposalText);
    let receipt: AppearanceOperationReceipt = { operationId, organizationId, actor, proposal, proposalDigest, changed, revision,
      internal, publication, committedAt, auditId: null };
    if (changed) {
      const internalChanged = changedScopes.includes('internal'), publicationChanged = changedScopes.includes('publication');
      // Retained columns stay database-native: DTO dates have millisecond precision,
      // whereas an unchanged legacy savedAt may retain PostgreSQL microseconds.
      await tx`UPDATE organizations SET internal_theme=${internal.preset},internal_font_pair=${internal.fontPair},
        internal_appearance_saved_at=CASE WHEN ${internalChanged} THEN ${internal.savedAt}::timestamptz ELSE internal_appearance_saved_at END,
        internal_appearance_actor_id=CASE WHEN ${internalChanged} THEN ${internal.savedBy?.id ?? null}::ulid ELSE internal_appearance_actor_id END,
        internal_appearance_actor_name=CASE WHEN ${internalChanged} THEN ${internal.savedBy?.name ?? null}::text ELSE internal_appearance_actor_name END,
        publication_theme=${publication.preset},publication_font_pair=${publication.fontPair},
        publication_appearance_saved_at=CASE WHEN ${publicationChanged} THEN ${publication.savedAt}::timestamptz ELSE publication_appearance_saved_at END,
        publication_appearance_actor_id=CASE WHEN ${publicationChanged} THEN ${publication.savedBy?.id ?? null}::ulid ELSE publication_appearance_actor_id END,
        publication_appearance_actor_name=CASE WHEN ${publicationChanged} THEN ${publication.savedBy?.name ?? null}::text ELSE publication_appearance_actor_name END,appearance_revision=${revision}
        WHERE id=${organizationId} AND appearance_revision=${current.revision}`;
      const event = (await tx`INSERT INTO audit_events(actor_id,organization_id,target_id,operation,summary,created_at)
        VALUES(${auth.user_id},${organizationId},${organizationId},'organization.appearance.changed',
          ${JSON.stringify(auditSummary(receipt, { internal: current.internal, publication: current.publication }))}::text::jsonb,${at}) RETURNING id::text`)[0];
      receipt = { ...receipt, auditId: event.id as string };
    }
    const validated = validateAppearanceOperationReceipt(receipt);
    if (!validated) throw new ApiError(503, 'Appearance could not be saved. Try again.');
    const receiptText = JSON.stringify(validated);
    await tx`INSERT INTO organization_appearance_operations(actor_id,operation_id,organization_id,proposal_text,proposal_digest,receipt_text,receipt_digest,changed,audit_event_id)
      VALUES(${auth.user_id},${operationId}::uuid,${organizationId},${proposalText},${proposalDigest},${receiptText},${sha(receiptText)},${changed},${validated.auditId})`;
    await finalAccess(tx, auth, organizationId, signal, true); return validated;
  });
}
