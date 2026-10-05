import type { SQL } from 'bun';
import { validateContentRecoveryQuery, validateContentRecoveryPage, type ContentRecoveryQuery, type ContentRecoveryPage } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { draftIdPattern } from './content-validation';
import { lockedContentLifecycle } from './content-lifecycle-review';

const unavailable = () => new ApiError(404, 'This Content recovery collection is unavailable.');
function notAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, 'The Content recovery request was interrupted.');
}

/** Read managed deletion metadata, without reading source bytes or extending a recovery deadline. */
export async function readContentRecoveryCollection(
  db: SQL, auth: Session, projectId: string, input: ContentRecoveryQuery, signal?: AbortSignal,
): Promise<ContentRecoveryPage> {
  const query = validateContentRecoveryQuery(input);
  if (!draftIdPattern.test(projectId) || !query) throw unavailable();
  notAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    await assertCurrentSession(tx, auth); notAborted(signal);
    if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
      throw new ApiError(401, 'Sign in to continue.');
    let project;
    try { project = await projectAccess(tx, auth, projectId, true, false); }
    catch (error) {
      if (error instanceof ApiError && [403,404].includes(error.status)) throw unavailable();
      throw error;
    }
    await assertCurrentSession(tx, auth); notAborted(signal);
    // The Project lock keeps participating collection/lifecycle writes stable.
    // Counts describe managed markers; sealed state is verified for every returned row.
    const instant = (await tx`SELECT date_trunc('milliseconds',clock_timestamp()) AS "asOf"`)[0]?.asOf;
    if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) throw unavailable();
    const asOf = instant.toISOString();
    const managed = 'c.lifecycle_revision>=2 AND c.deleted_at IS NOT NULL AND c.recovery_deadline IS NOT NULL AND c.lifecycle_audit_id IS NOT NULL';
    const counts = (await tx.unsafe(`SELECT count(*)::float8 AS "totalAll",
      count(*) FILTER(WHERE position(lower($3) in lower(c.title))>0)::float8 AS total
      FROM contents c WHERE c.project_id=$1::ulid AND c.kind=$2 AND ${managed}`, [projectId,query.kind,query.q]))[0];
    const total = counts?.total, totalAll = counts?.totalAll;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(totalAll) || total < 0 || totalAll < total) throw unavailable();
    const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
    const rows = await tx.unsafe(`SELECT c.id::text FROM contents c WHERE c.project_id=$1::ulid AND c.kind=$2
      AND ${managed} AND position(lower($3) in lower(c.title))>0
      ORDER BY ${query.sort === 'newest' ? 'c.deleted_at DESC,c.id DESC' : 'lower(c.title),c.id'} LIMIT $4 OFFSET $5`,
      [projectId,query.kind,query.q,query.pageSize,(page-1)*query.pageSize]);
    const items = [];
    for (const row of rows) {
      notAborted(signal);
      // Reuse current record/Audit/predecessor and retained authoring-fence checks.
      // Never silently discard a corrupt row after it contributed to the counts.
      const { review } = await lockedContentLifecycle(tx, auth, row.id, query.kind, signal);
      items.push({ content: review.content, canRestore: review.content.recoveryDeadline !== null
        && Date.parse(review.content.recoveryDeadline) > instant.getTime() });
    }
    const result = validateContentRecoveryPage({ organizationId: project.organizationId, projectId, asOf, query, page, total, totalAll, items });
    if (!result) throw unavailable();
    await assertCurrentSession(tx, auth); notAborted(signal);
    return result;
  });
}
