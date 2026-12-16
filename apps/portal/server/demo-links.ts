import type { SQL, TransactionSQL } from 'bun';
import {
  canManageProjectContent, canonicalDemoLinkCreateProposal, canonicalDemoLinkRevokeProposal, canonicalDemoLinkRenameProposal,
  validateDemoLinkCreateProposal, validateDemoLinkRevokeProposal, validateDemoLinkRenameProposal,
  validateDemoLink, validateDemoLinkOperation, type DemoPublication,
} from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, audit, type Session } from './core';
import { isDeepStrictEqual } from 'node:util';
import { projectAccess } from './projects';
import { extensionDigest } from './extension-protocol';
import { readStoredDemoPublication } from './demo-publications';

type Scope = { id: string; projectId: string; organizationId: string; organizationSlug: string; projectSlug: string; canManage: boolean };
type Link = ReturnType<typeof validateDemoLink>;
export type StoredDemoLinkRow = {
  id: string; projectId: string; contentId: string; publicationId: string; name: string; slug: string;
  organizationSlug: string; projectSlug: string; creatorId: string; creatorName: string;
  created_at: Date; expires_at: Date | null; revoked_at: Date | null; revision: number; create_audit_id: string; state_audit_id: string;
};
export type DemoLinkCreationAudit = { id: string; project_id: string; actor_id: string; operation: string; target_id: string; summary: Record<string, unknown> };
export type DemoLinkRevocationAudit = DemoLinkCreationAudit;
export type DemoLinkAction = 'create' | 'revoke' | 'rename';
const unavailable = () => new ApiError(404, 'This Demo is unavailable.');
const conflict = () => new ApiError(409, 'This Link operation changed. Check its exact outcome.');
export function demoLinkProposal(action: DemoLinkAction, body: Record<string, unknown>) {
  try { return action === 'create' ? validateDemoLinkCreateProposal(body) : action === 'rename' ? validateDemoLinkRenameProposal(body) : validateDemoLinkRevokeProposal(body); }
  catch { throw new ApiError(422, 'Check the Link name, slug, expiry and reviewed Publication.'); }
}
async function authority(tx: TransactionSQL, auth: Session, id: string, manage: boolean, signal?: AbortSignal): Promise<Scope> {
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
  const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
  if (!target) throw unavailable();
  assertRequest(signal);
  const project = await projectAccess(tx, auth, target.project_id, manage);
  assertRequest(signal);
  const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
    o.slug AS "organizationSlug",p.slug AS "projectSlug" FROM contents c JOIN projects p ON p.id=c.project_id
    JOIN organizations o ON o.id=c.organization_id WHERE c.id=${id} AND c.kind='demo' AND c.deleted_at IS NULL FOR UPDATE OF c`)[0];
  if (!row || row.organizationId !== project.organizationId) throw unavailable();
  return { ...row, canManage: canManageProjectContent(project.role) } as Scope;
}
function assertRequest(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, "The Link request was interrupted.");
}
async function operationLock(tx: TransactionSQL, actorId: string, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:demo-link:${operationId}`},0))`;
}
export async function storedDemoLink(tx: TransactionSQL, scope: { id: string; projectId: string }, id: string): Promise<Link> {
  const row = (await tx`SELECT id::text,project_id::text AS "projectId",content_id::text AS "contentId",publication_id::text AS "publicationId",
    name,slug,organization_slug AS "organizationSlug",project_slug AS "projectSlug",created_by::text AS "creatorId",creator_name AS "creatorName",
    created_at,expires_at,revoked_at,revision,create_audit_id::text,state_audit_id::text FROM demo_links
    WHERE id=${id} AND content_id=${scope.id} AND project_id=${scope.projectId} FOR UPDATE`)[0] as StoredDemoLinkRow | undefined;
  if (!row) throw unavailable();
  const event = (await tx`SELECT id::text,project_id::text,actor_id::text,operation,summary,target_id::text FROM audit_events
    WHERE id=${row.create_audit_id} AND project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit | undefined;
  const revocation = (await tx`SELECT id::text,project_id::text,actor_id::text,operation,target_id::text,summary FROM audit_events WHERE target_id=${id}
    AND project_id=${scope.projectId} AND operation='content.demo.link_revoked'`)[0] as DemoLinkRevocationAudit | undefined;
  const state = (await tx`SELECT id::text,project_id::text,actor_id::text,operation,target_id::text,summary FROM audit_events
    WHERE id=${row.state_audit_id} AND project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit | undefined;
  const previousId = renamePreviousAuditId(state);
  const previous = previousId ? (await tx`SELECT id::text,project_id::text,actor_id::text,operation,target_id::text,summary FROM audit_events
    WHERE id=${previousId} AND project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit | undefined : undefined;
  return validateStoredDemoLinkRow(scope, row, event, revocation, state, previous);
}
// Current reads verify the latest state; historical receipts verify their own immutable transition.
export function validateStoredDemoLinkRow(scope: { id: string; projectId: string }, row: StoredDemoLinkRow,
  event: DemoLinkCreationAudit | undefined, revocation: DemoLinkRevocationAudit | undefined,
  state: DemoLinkCreationAudit | undefined, previousState: DemoLinkCreationAudit | undefined): Link {
  try {
    if (row.contentId !== scope.id || row.projectId !== scope.projectId) throw Error();
    const link = validateDemoLink({ id: row.id, projectId: row.projectId, contentId: row.contentId, publicationId: row.publicationId,
      kind: 'demo', name: row.name, slug: row.slug, path: { organizationSlug: row.organizationSlug, projectSlug: row.projectSlug, linkSlug: row.slug },
      createdAt: row.created_at.toISOString(), createdBy: { id: row.creatorId, name: row.creatorName },
      expiresAt: row.expires_at?.toISOString() ?? null, revokedAt: row.revoked_at?.toISOString() ?? null, revision: row.revision });
    if (!event || event.id !== row.create_audit_id || event.project_id !== scope.projectId || event.actor_id !== link.createdBy.id
      || event.operation !== 'content.demo.link_created' || event.target_id !== link.id) throw Error();
    // Validate the original label through the same strict Link grammar, without substituting today's label.
    const created = validateDemoLink({ ...link, name: event.summary.name, revision: 1, revokedAt: null });
    if (!isDeepStrictEqual(event.summary, creationSummary(created))) throw Error();
    if (link.revokedAt === null ? !!revocation : !revocation) throw Error();
    if (revocation) {
      const r = revocation.summary;
      if (revocation.project_id !== scope.projectId || revocation.operation !== 'content.demo.link_revoked' || revocation.target_id !== link.id
        || r.contentId !== scope.id || r.publicationId !== link.publicationId || r.slug !== link.slug
        || r.revokedAt !== link.revokedAt || !Number.isSafeInteger(r.revision)
        || Number(r.revision) < 2 || Number(r.revision) > link.revision) throw Error();
      const historical = validateDemoLink({ ...link, name: r.name ?? created.name, revision: r.revision });
      if (!isDeepStrictEqual(r, revocationSummary(historical, 'name' in r))) throw Error();
    }
    if (!state || state.id !== row.state_audit_id || state.project_id !== scope.projectId || state.target_id !== link.id) throw Error();
    if (state.operation === 'content.demo.link_created') {
      if (state.id !== event.id || link.name !== created.name || link.revision !== 1 || link.revokedAt !== null) throw Error();
    } else if (state.operation === 'content.demo.link_revoked') {
      if (!revocation || state.id !== revocation.id || state.summary.revision !== link.revision
        || (state.summary.name ?? created.name) !== link.name) throw Error();
    } else if (state.operation === 'content.demo.link_renamed') {
      const r = state.summary;
      const previousId = renamePreviousAuditId(state);
      if (!previousState || previousState.id !== previousId) throw Error();
      const previous = auditResult(previousState, link, event);
      if (previous.name !== r.previousName || previous.revision !== r.previousRevision || previous.revokedAt !== link.revokedAt
        || previous.name === link.name || previous.revision !== link.revision - 1
        || !isDeepStrictEqual(r, renameSummary(previous, link, previousState.id))
        || revocation && Number(revocation.summary.revision) >= link.revision) throw Error();
    } else throw Error();
    return link;
  } catch { throw conflict(); }
}
function creationSummary(link: NonNullable<Link>) {
  return { contentId: link.contentId, publicationId: link.publicationId, slug: link.slug, name: link.name,
    path: link.path, expiresAt: link.expiresAt, createdAt: link.createdAt };
}
function revocationSummary(link: NonNullable<Link>, complete = true) {
  return { contentId: link.contentId, publicationId: link.publicationId, slug: link.slug,
    ...(complete ? { name: link.name } : {}), revokedAt: link.revokedAt, revision: link.revision };
}
function renameSummary(before: NonNullable<Link>, after: NonNullable<Link>, previousStateAuditId: string) {
  return { contentId: after.contentId, publicationId: after.publicationId, slug: after.slug,
    previousStateAuditId, previousName: before.name, previousRevision: before.revision, name: after.name,
    revision: after.revision, revokedAt: after.revokedAt };
}
function renamePreviousAuditId(event: DemoLinkCreationAudit | undefined): string | null {
  if (event?.operation !== 'content.demo.link_renamed') return null;
  const id = event.summary.previousStateAuditId;
  if (typeof id !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id)) throw conflict();
  return id;
}
// Inspect only this Audit's resulting state, never recursively replay its predecessors.
function auditResult(event: DemoLinkCreationAudit, identity: NonNullable<Link>, creation: DemoLinkCreationAudit): NonNullable<Link> {
  if (event.project_id !== identity.projectId || event.target_id !== identity.id
    || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(event.actor_id)) throw Error();
  const created = validateDemoLink({ ...identity, name: creation.summary.name, revision: 1, revokedAt: null });
  if (event.operation === 'content.demo.link_created') {
    if (event.id !== creation.id || event.actor_id !== created.createdBy.id
      || !isDeepStrictEqual(event.summary, creationSummary(created))) throw Error();
    return created;
  }
  const r = event.summary;
  const result = validateDemoLink({ ...identity, name: r.name ?? created.name, revision: r.revision, revokedAt: r.revokedAt });
  if (event.operation === 'content.demo.link_revoked') {
    if (result.revokedAt === null || result.revision < 2
      || !isDeepStrictEqual(r, revocationSummary(result, 'name' in r))) throw Error();
  } else if (event.operation === 'content.demo.link_renamed') {
    const previousId = renamePreviousAuditId(event);
    const before = validateDemoLink({ ...result, name: r.previousName, revision: r.previousRevision });
    if (!previousId || before.name === result.name || before.revision !== result.revision - 1
      || !isDeepStrictEqual(r, renameSummary(before, result, previousId))) throw Error();
  } else throw Error();
  return result;
}
async function prior(tx: TransactionSQL, actorId: string, scope: Pick<Scope, 'id' | 'projectId'>, operationId: string, action: DemoLinkAction, digest?: string) {
  const row = (await tx`SELECT project_id::text,content_id::text,link_id::text,action,proposal_digest,receipt_text,receipt_digest,audit_event_id::text
    FROM demo_link_operations WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0];
  if (!row) return null;
  if (!row.content_id) throw new ApiError(410, 'This Link operation is no longer available.');
  if (row.content_id !== scope.id || row.project_id !== scope.projectId || row.action !== action
    || digest !== undefined && row.proposal_digest !== digest) throw conflict();
  try {
    if (extensionDigest(row.receipt_text) !== row.receipt_digest) throw Error();
    const receipt = validateDemoLinkOperation(JSON.parse(row.receipt_text));
    const current = await storedDemoLink(tx, scope, row.link_id);
    await readStoredDemoPublication(tx, scope, current.publicationId);
    const expectedDigest = extensionDigest(action === 'create'
      ? canonicalDemoLinkCreateProposal({ contentId: scope.id, publicationId: receipt.link.publicationId,
          name: receipt.link.name, slug: receipt.link.slug, expiresAt: receipt.link.expiresAt })
      : action === 'rename'
        ? canonicalDemoLinkRenameProposal({ contentId: scope.id, linkId: receipt.link.id, revision: receipt.link.revision - 1, name: receipt.link.name })
        : canonicalDemoLinkRevokeProposal({ contentId: scope.id, linkId: receipt.link.id, revision: receipt.link.revision - 1 }));
    if (row.proposal_digest !== expectedDigest || receipt.link.id !== row.link_id) throw Error();
    const { name: _n, revision: _r, revokedAt: _a, ...facts } = receipt.link;
    const { name: _cn, revision: _cr, revokedAt: _ca, ...currentFacts } = current;
    if (receipt.operationId !== operationId.toLowerCase() || receipt.action !== action
      || !isDeepStrictEqual(facts, currentFacts)) throw Error();
    const event = (await tx`SELECT id::text,project_id::text,actor_id::text,operation,target_id::text,summary FROM audit_events
      WHERE id=${row.audit_event_id} AND project_id=${scope.projectId}`)[0];
    if (!event || event.actor_id !== actorId || event.target_id !== current.id
      || event.operation !== `content.demo.link_${action === 'create' ? 'created' : action === 'rename' ? 'renamed' : 'revoked'}`) throw Error();
    if (action === 'create') {
      const binding = (await tx`SELECT create_audit_id::text FROM demo_links WHERE id=${current.id}
        AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0];
      if (binding?.create_audit_id !== event.id || !isDeepStrictEqual(event.summary, creationSummary(receipt.link))) throw Error();
    } else if (action === 'revoke') {
      if (receipt.link.revokedAt !== current.revokedAt || !isDeepStrictEqual(event.summary,
        revocationSummary(receipt.link, 'name' in event.summary))) throw Error();
      // Legacy revocations predate Rename, so their retained label is the creation label.
      if (!('name' in event.summary)) {
        const creation = (await tx`SELECT a.summary FROM demo_links l JOIN audit_events a ON a.id=l.create_audit_id
          WHERE l.id=${current.id} AND l.content_id=${scope.id} AND l.project_id=${scope.projectId}`)[0];
        if (creation.summary.name !== receipt.link.name) throw Error();
      }
    } else {
      const previousId = renamePreviousAuditId(event);
      if (!previousId) throw Error();
      const previous = (await tx`SELECT id::text,project_id::text,actor_id::text,operation,target_id::text,summary FROM audit_events
        WHERE id=${previousId} AND project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit | undefined;
      const creation = (await tx`SELECT a.id::text,a.project_id::text,a.actor_id::text,a.operation,a.target_id::text,a.summary
        FROM demo_links l JOIN audit_events a ON a.id=l.create_audit_id
        WHERE l.id=${current.id} AND l.content_id=${scope.id} AND l.project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit;
      if (!previous) throw Error();
      const before = auditResult(previous, receipt.link, creation);
      if (before.revokedAt !== receipt.link.revokedAt || before.name !== event.summary.previousName
        || before.revision !== event.summary.previousRevision || before.revision !== receipt.link.revision - 1
        || before.name === receipt.link.name
        || !isDeepStrictEqual(event.summary, renameSummary(before, receipt.link, previousId))) throw Error();
    }
    return receipt;
  } catch { throw conflict(); }
}
export async function reviewDemoLinks(db: SQL, auth: Session, id: string, publicBaseUrl: string, signal?: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertRequest(signal);
    const scope = await authority(tx, auth, id, false, signal); assertRequest(signal);
    const rows = await tx`SELECT id::text FROM demo_links WHERE content_id=${id} AND project_id=${scope.projectId} ORDER BY created_at DESC,id DESC`;
    const links: Link[] = [];
    for (const row of rows) links.push(await storedDemoLink(tx, scope, row.id));
    const latest = (await tx`SELECT id::text FROM demo_publications WHERE content_id=${id} AND project_id=${scope.projectId} ORDER BY published_at DESC,id DESC LIMIT 1`)[0];
    const targets = new Set<string>([...(latest ? [latest.id as string] : []), ...links.map(link => link.publicationId)]);
    const publications: DemoPublication[] = [];
    for (const target of targets) publications.push((await readStoredDemoPublication(tx, scope, target)).publication);
    const publication = latest ? publications[0]! : null;
    await assertCurrentSession(tx, auth); assertRequest(signal);
    return { links, canManage: scope.canManage, publicBaseUrl, organizationSlug: scope.organizationSlug, projectSlug: scope.projectSlug, publication, publications };
  });
}
export async function readDemoLinkOperation(db: SQL, auth: Session, id: string, operationId: string, action: DemoLinkAction, signal?: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    assertRequest(signal);
    await operationLock(tx, auth.user_id, operationId); assertRequest(signal);
    const scope = await authority(tx, auth, id, false, signal); assertRequest(signal);
    const operation = await prior(tx, auth.user_id, scope, operationId, action);
    await assertCurrentSession(tx, auth); assertRequest(signal);
    return { operation };
  });
}
export async function changeDemoLink(db: SQL, auth: Session, id: string, operationId: string, action: DemoLinkAction, input: Record<string, unknown>, signal?: AbortSignal) {
  const proposal = demoLinkProposal(action, input);
  return authenticatedMutation(db, auth, tx => changeDemoLinkForActor(tx, {
    userId: auth.user_id, name: auth.name, assertCurrent: current => assertCurrentSession(current, auth),
  }, id, operationId, action, proposal, (current, target) => authority(current, auth, target, true, signal), signal));
}
/** Caller has already authorized/locked the content; immutable receipt reads need no later operation lock. */
export async function readDemoLinkReceiptForActor(tx: TransactionSQL, actorId: string, scope: Pick<Scope, 'id' | 'projectId'>, operationId: string, action: DemoLinkAction) {
  return prior(tx, actorId, scope, operationId, action);
}
/** Native operation admission precedes tenant checks; the caller supplies its real credential authority. */
export async function changeDemoLinkForActor(tx: TransactionSQL, actor: {
  userId: string; name: string; assertCurrent(tx: TransactionSQL): Promise<void>;
}, id: string, operationId: string, action: DemoLinkAction, input: Record<string, unknown>,
  authorize: (tx: TransactionSQL, id: string) => Promise<Scope>, signal?: AbortSignal) {
  const proposal = demoLinkProposal(action, input);
  const digest = extensionDigest(action === 'create' ? canonicalDemoLinkCreateProposal({ contentId: id, ...validateDemoLinkCreateProposal(proposal) })
    : action === 'rename' ? canonicalDemoLinkRenameProposal({ contentId: id, ...validateDemoLinkRenameProposal(proposal) })
      : canonicalDemoLinkRevokeProposal({ contentId: id, ...validateDemoLinkRevokeProposal(proposal) }));
  try {
      await actor.assertCurrent(tx);
      assertRequest(signal);
      await operationLock(tx, actor.userId, operationId); assertRequest(signal);
      const scope = await authorize(tx, id); assertRequest(signal);
      if (scope.id !== id || !scope.canManage) throw unavailable();
      const saved = await prior(tx, actor.userId, scope, operationId, action, digest);
      if (saved) { await actor.assertCurrent(tx); assertRequest(signal); return { operation: saved }; }
      let linkId: string, auditId: string;
      if (action === 'create') {
        const create = validateDemoLinkCreateProposal(proposal);
        await readStoredDemoPublication(tx, scope, create.publicationId);
        const now = (await tx`SELECT clock_timestamp() AS at`)[0].at as Date;
        if (create.expiresAt !== null && new Date(create.expiresAt).getTime() <= now.getTime())
          throw new ApiError(422, 'Choose a future Link expiry.', { expiresAt: 'Expiry must be in the future.' });
        await tx`INSERT INTO public_document_paths(organization_slug,project_slug,link_slug)
          VALUES(${scope.organizationSlug},${scope.projectSlug},${create.slug})`;
        linkId = (await tx`SELECT gen_ulid()::text AS id`)[0].id;
        await audit(tx, actor.userId, scope.organizationId, linkId, 'content.demo.link_created',
          { contentId: id, publicationId: create.publicationId, slug: create.slug, name: create.name,
            path: { organizationSlug: scope.organizationSlug, projectSlug: scope.projectSlug, linkSlug: create.slug },
            expiresAt: create.expiresAt, createdAt: now.toISOString() }, scope.projectId);
        auditId = (await tx`SELECT id::text FROM audit_events WHERE target_id=${linkId} AND operation='content.demo.link_created' AND project_id=${scope.projectId}`)[0].id;
        await tx`INSERT INTO demo_links(id,project_id,content_id,publication_id,name,slug,organization_slug,project_slug,created_by,creator_name,created_at,expires_at,create_audit_id,state_audit_id)
          VALUES(${linkId},${scope.projectId},${id},${create.publicationId},${create.name},${create.slug},${scope.organizationSlug},${scope.projectSlug},${actor.userId},${actor.name},${now},${create.expiresAt}::timestamptz,${auditId},${auditId})`;
      } else {
        const mutation = action === 'rename' ? validateDemoLinkRenameProposal(proposal) : validateDemoLinkRevokeProposal(proposal);
        const before = await storedDemoLink(tx, scope, mutation.linkId);
        if (before.revision !== mutation.revision || action === 'revoke' && before.revokedAt !== null)
          throw new ApiError(409, action === 'rename' ? 'This Link changed. Review its current name before saving.'
            : 'This Link changed. Review its current status before revoking.');
        if (before.revision >= 1e9) throw new ApiError(422, 'This Link cannot accept another revision.');
        if ('name' in mutation && before.name === mutation.name)
          throw new ApiError(422, 'Choose a different internal Link name.', { name: 'The Link already has this name.' });
        linkId = before.id;
        const after = action === 'rename'
          ? { ...before, name: validateDemoLinkRenameProposal(mutation).name, revision: before.revision + 1 }
          : { ...before, revokedAt: ((await tx`SELECT clock_timestamp() AS at`)[0].at as Date).toISOString(), revision: before.revision + 1 };
        const previousStateId = (await tx`SELECT state_audit_id::text FROM demo_links WHERE id=${linkId}
          AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0].state_audit_id as string;
        const operationName = `content.demo.link_${action === 'rename' ? 'renamed' : 'revoked'}`;
        await audit(tx, actor.userId, scope.organizationId, linkId, operationName,
          action === 'rename' ? renameSummary(before, after, previousStateId) : revocationSummary(after), scope.projectId);
        // Audit timestamps may precede a lock wait; bind the exact resulting revision instead of newest time.
        const events = await tx`SELECT id::text FROM audit_events WHERE target_id=${linkId} AND project_id=${scope.projectId}
          AND operation=${operationName} AND summary->>'revision'=${String(after.revision)} LIMIT 2`;
        if (events.length !== 1) throw conflict();
        auditId = events[0].id;
        if (action === 'rename') {
          await tx`UPDATE demo_links SET name=${after.name},revision=${after.revision},state_audit_id=${auditId} WHERE id=${linkId}`;
        } else {
          await tx`UPDATE demo_links SET revoked_at=${after.revokedAt}::timestamptz,revision=${after.revision},state_audit_id=${auditId} WHERE id=${linkId}`;
        }
      }
      const operation = validateDemoLinkOperation({ operationId, action, link: await storedDemoLink(tx, scope, linkId) });
      const text = JSON.stringify(operation);
      await tx`INSERT INTO demo_link_operations(actor_id,operation_id,project_id,content_id,link_id,action,proposal_digest,receipt_text,receipt_digest,audit_event_id)
        VALUES(${actor.userId},${operationId}::uuid,${scope.projectId},${id},${linkId},${action},${digest},${text},${extensionDigest(text)},${auditId})`;
      await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${scope.projectId}`;
      if (action === 'create' && operation.link.expiresAt !== null) {
        const valid = (await tx`SELECT ${operation.link.expiresAt}::timestamptz>clock_timestamp() AS allowed`)[0];
        if (!valid.allowed) throw new ApiError(422, 'Choose a future Link expiry.', { expiresAt: 'Expiry must be in the future.' });
      }
      await actor.assertCurrent(tx); assertRequest(signal);
      return { operation };
  } catch (error) {
    if ((error as { errno?: string }).errno === '23505') throw new ApiError(409, 'This public Link slug or URL has already been used.', { slug: 'Choose a new Link slug.' });
    throw error;
  }
}
