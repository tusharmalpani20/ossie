import type { SQL, TransactionSQL } from 'bun';
import {
  canonicalDemoLinkCreateProposal, canonicalDemoLinkRevokeProposal,
  validateDemoLinkCreateProposal, validateDemoLinkRevokeProposal,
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
  created_at: Date; expires_at: Date | null; revoked_at: Date | null; revision: number; create_audit_id: string;
};
export type DemoLinkCreationAudit = { actor_id: string; operation: string; target_id: string; summary: Record<string, unknown> };
export type DemoLinkRevocationAudit = { summary: Record<string, unknown> };
export type DemoLinkAction = 'create' | 'revoke';
const unavailable = () => new ApiError(404, 'This Demo is unavailable.');
const conflict = () => new ApiError(409, 'This Link operation changed. Check its exact outcome.');
export function demoLinkProposal(action: DemoLinkAction, body: Record<string, unknown>) {
  try { return action === 'create' ? validateDemoLinkCreateProposal(body) : validateDemoLinkRevokeProposal(body); }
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
  return { ...row, canManage: project.role === 'admin' || project.role === 'owner' } as Scope;
}
function assertRequest(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, "The Link request was interrupted.");
}
async function operationLock(tx: TransactionSQL, auth: Session, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-link:${operationId}`},0))`;
}
export async function storedDemoLink(tx: TransactionSQL, scope: { id: string; projectId: string }, id: string): Promise<Link> {
  const row = (await tx`SELECT id::text,project_id::text AS "projectId",content_id::text AS "contentId",publication_id::text AS "publicationId",
    name,slug,organization_slug AS "organizationSlug",project_slug AS "projectSlug",created_by::text AS "creatorId",creator_name AS "creatorName",
    created_at,expires_at,revoked_at,revision,create_audit_id::text FROM demo_links
    WHERE id=${id} AND content_id=${scope.id} AND project_id=${scope.projectId} FOR UPDATE`)[0] as StoredDemoLinkRow | undefined;
  if (!row) throw unavailable();
  const event = (await tx`SELECT actor_id::text,operation,summary,target_id::text FROM audit_events
    WHERE id=${row.create_audit_id} AND project_id=${scope.projectId}`)[0] as DemoLinkCreationAudit | undefined;
  const revocation = (await tx`SELECT summary FROM audit_events WHERE target_id=${id}
    AND project_id=${scope.projectId} AND operation='content.demo.link_revoked'`)[0] as DemoLinkRevocationAudit | undefined;
  return validateStoredDemoLinkRow(scope, row, event, revocation);
}
// Pure integrity validation also supports a bounded page of Links with batched Audits.
export function validateStoredDemoLinkRow(scope: { id: string; projectId: string }, row: StoredDemoLinkRow,
  event: DemoLinkCreationAudit | undefined, revocation: DemoLinkRevocationAudit | undefined): Link {
  try {
    if (row.contentId !== scope.id || row.projectId !== scope.projectId) throw Error();
    const link = validateDemoLink({ id: row.id, projectId: row.projectId, contentId: row.contentId, publicationId: row.publicationId,
      kind: 'demo', name: row.name, slug: row.slug, path: { organizationSlug: row.organizationSlug, projectSlug: row.projectSlug, linkSlug: row.slug },
      createdAt: row.created_at.toISOString(), createdBy: { id: row.creatorId, name: row.creatorName },
      expiresAt: row.expires_at?.toISOString() ?? null, revokedAt: row.revoked_at?.toISOString() ?? null, revision: row.revision });
    if (!event || event.actor_id !== link.createdBy.id || event.operation !== 'content.demo.link_created'
      || event.target_id !== link.id || event.summary.contentId !== scope.id || event.summary.publicationId !== link.publicationId || event.summary.slug !== link.slug
      || event.summary.name !== link.name || event.summary.createdAt !== link.createdAt
      || event.summary.expiresAt !== link.expiresAt || !isDeepStrictEqual(event.summary.path, link.path)) throw Error();
    if (link.revokedAt === null ? !!revocation : !revocation
      || revocation.summary.revokedAt !== link.revokedAt || revocation.summary.revision !== link.revision
      || revocation.summary.contentId !== scope.id || revocation.summary.publicationId !== link.publicationId) throw Error();
    return link;
  } catch { throw conflict(); }
}
async function prior(tx: TransactionSQL, auth: Session, scope: Scope, operationId: string, action: DemoLinkAction, digest?: string) {
  const row = (await tx`SELECT project_id::text,content_id::text,link_id::text,action,proposal_digest,receipt_text,receipt_digest,audit_event_id::text
    FROM demo_link_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0];
  if (!row) return null;
  if (!row.content_id) throw new ApiError(410, 'This Link operation is no longer available.');
  if (row.content_id !== scope.id || row.project_id !== scope.projectId || row.action !== action
    || digest !== undefined && row.proposal_digest !== digest) throw conflict();
  try {
    if (extensionDigest(row.receipt_text) !== row.receipt_digest) throw Error();
    const receipt = validateDemoLinkOperation(JSON.parse(row.receipt_text));
    const current = await storedDemoLink(tx, scope, row.link_id);
    await readStoredDemoPublication(tx, scope, current.publicationId);
    const binding = (await tx`SELECT create_audit_id::text FROM demo_links WHERE id=${current.id}
      AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0];
    if (action === 'create' && binding?.create_audit_id !== row.audit_event_id) throw Error();
    const expectedDigest = extensionDigest(action === 'create'
      ? canonicalDemoLinkCreateProposal({ contentId: scope.id, publicationId: receipt.link.publicationId, name: receipt.link.name, slug: receipt.link.slug, expiresAt: receipt.link.expiresAt })
      : canonicalDemoLinkRevokeProposal({ contentId: scope.id, linkId: receipt.link.id, revision: receipt.link.revision - 1 }));
    if (row.proposal_digest !== expectedDigest || receipt.link.id !== row.link_id) throw Error();
    const { revision: _r, revokedAt: _a, ...facts } = receipt.link;
    const { revision: _cr, revokedAt: _ca, ...currentFacts } = current;
    if (receipt.operationId !== operationId.toLowerCase() || receipt.action !== action
      || JSON.stringify(facts) !== JSON.stringify(currentFacts)) throw Error();
    const event = (await tx`SELECT actor_id::text,operation,target_id::text,summary FROM audit_events
      WHERE id=${row.audit_event_id} AND project_id=${scope.projectId}`)[0];
    if (!event || event.actor_id !== auth.user_id || event.target_id !== current.id
      || event.operation !== (action === 'create' ? 'content.demo.link_created' : 'content.demo.link_revoked')
      || !isDeepStrictEqual(event.summary, action === 'create'
        ? { contentId: scope.id, publicationId: receipt.link.publicationId, slug: receipt.link.slug, name: receipt.link.name,
            path: receipt.link.path, expiresAt: receipt.link.expiresAt, createdAt: receipt.link.createdAt }
        : { contentId: scope.id, publicationId: receipt.link.publicationId, slug: receipt.link.slug,
            revokedAt: receipt.link.revokedAt, revision: receipt.link.revision })) throw Error();
    if (action === 'revoke' && (receipt.link.revokedAt !== current.revokedAt || receipt.link.revision !== current.revision)) throw Error();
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
    await operationLock(tx, auth, operationId); assertRequest(signal);
    const scope = await authority(tx, auth, id, false, signal); assertRequest(signal);
    const operation = await prior(tx, auth, scope, operationId, action);
    await assertCurrentSession(tx, auth); assertRequest(signal);
    return { operation };
  });
}
export async function changeDemoLink(db: SQL, auth: Session, id: string, operationId: string, action: DemoLinkAction, input: Record<string, unknown>, signal?: AbortSignal) {
  const proposal = demoLinkProposal(action, input);
  const digest = extensionDigest(action === 'create' ? canonicalDemoLinkCreateProposal({ contentId: id, ...validateDemoLinkCreateProposal(proposal) })
    : canonicalDemoLinkRevokeProposal({ contentId: id, ...validateDemoLinkRevokeProposal(proposal) }));
  try {
    return await authenticatedMutation(db, auth, async tx => {
      assertRequest(signal);
      await operationLock(tx, auth, operationId); assertRequest(signal);
      const scope = await authority(tx, auth, id, true, signal); assertRequest(signal);
      const saved = await prior(tx, auth, scope, operationId, action, digest);
      if (saved) { await assertCurrentSession(tx, auth); assertRequest(signal); return { operation: saved }; }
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
        await audit(tx, auth.user_id, scope.organizationId, linkId, 'content.demo.link_created',
          { contentId: id, publicationId: create.publicationId, slug: create.slug, name: create.name,
            path: { organizationSlug: scope.organizationSlug, projectSlug: scope.projectSlug, linkSlug: create.slug },
            expiresAt: create.expiresAt, createdAt: now.toISOString() }, scope.projectId);
        auditId = (await tx`SELECT id::text FROM audit_events WHERE target_id=${linkId} AND operation='content.demo.link_created' AND project_id=${scope.projectId}`)[0].id;
        await tx`INSERT INTO demo_links(id,project_id,content_id,publication_id,name,slug,organization_slug,project_slug,created_by,creator_name,created_at,expires_at,create_audit_id)
          VALUES(${linkId},${scope.projectId},${id},${create.publicationId},${create.name},${create.slug},${scope.organizationSlug},${scope.projectSlug},${auth.user_id},${auth.name},${now},${create.expiresAt}::timestamptz,${auditId})`;
      } else {
        const revoke = validateDemoLinkRevokeProposal(proposal);
        const before = await storedDemoLink(tx, scope, revoke.linkId);
        if (before.revision !== revoke.revision || before.revokedAt !== null) throw new ApiError(409, 'This Link changed. Review its current status before revoking.');
        linkId = before.id;
        const revoked = (await tx`UPDATE demo_links SET revoked_at=clock_timestamp(),revision=revision+1 WHERE id=${linkId}
          RETURNING revoked_at,revision`)[0];
        await audit(tx, auth.user_id, scope.organizationId, linkId, 'content.demo.link_revoked',
          { contentId: id, publicationId: before.publicationId, slug: before.slug,
            revokedAt: revoked.revoked_at.toISOString(), revision: revoked.revision }, scope.projectId);
        auditId = (await tx`SELECT id::text FROM audit_events WHERE target_id=${linkId} AND operation='content.demo.link_revoked' AND project_id=${scope.projectId}`)[0].id;
      }
      const operation = validateDemoLinkOperation({ operationId, action, link: await storedDemoLink(tx, scope, linkId) });
      const text = JSON.stringify(operation);
      await tx`INSERT INTO demo_link_operations(actor_id,operation_id,project_id,content_id,link_id,action,proposal_digest,receipt_text,receipt_digest,audit_event_id)
        VALUES(${auth.user_id},${operationId}::uuid,${scope.projectId},${id},${linkId},${action},${digest},${text},${extensionDigest(text)},${auditId})`;
      await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${scope.projectId}`;
      if (action === 'create' && operation.link.expiresAt !== null) {
        const valid = (await tx`SELECT ${operation.link.expiresAt}::timestamptz>clock_timestamp() AS allowed`)[0];
        if (!valid.allowed) throw new ApiError(422, 'Choose a future Link expiry.', { expiresAt: 'Expiry must be in the future.' });
      }
      await assertCurrentSession(tx, auth); assertRequest(signal);
      return { operation };
    });
  } catch (error) {
    if ((error as { errno?: string }).errno === '23505') throw new ApiError(409, 'This public Link slug or URL has already been used.', { slug: 'Choose a new Link slug.' });
    throw error;
  }
}
