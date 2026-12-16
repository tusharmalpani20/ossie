import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, audit, authenticatedMutation, jsonBody, requiredId, value, type Session } from "./core";

import { projectCollectionSummaries } from "./project-overview-summaries";

type Db = SQL | TransactionSQL;
const operationPattern = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9A-HJKMNP-TV-Z]{26})$/i;
const unavailable = () => new ApiError(404, "This Project is unavailable.");
export const projectSelect = `SELECT p.id::text,p.organization_id::text AS "organizationId",p.name,p.slug,p.description,p.revision,
 CASE WHEN om.role='admin' THEN 'admin' WHEN p.owner_id=$1::ulid THEN 'owner' WHEN pm.role='admin' THEN 'project_admin' ELSE 'member' END AS role,
 json_build_object('id',u.id::text,'name',u.name) AS owner,
 (SELECT count(*)::int FROM project_memberships members WHERE members.project_id=p.id) AS "memberCount",p.updated_at AS "updatedAt",
 p.deleted_at AS "deletedAt",p.recovery_deadline AS "recoveryDeadline"
 FROM projects p JOIN users u ON u.id=p.owner_id
 JOIN organization_memberships om ON om.organization_id=p.organization_id AND om.user_id=$1::ulid
 LEFT JOIN project_memberships pm ON pm.project_id=p.id AND pm.user_id=$1::ulid
 WHERE (om.role='admin' OR pm.user_id IS NOT NULL)`;
export async function readProject(db: Db, auth: Pick<Session, "user_id">, id: string, includeDeleted = false) {
  const rows = await db.unsafe(`${projectSelect} AND p.id=$2::ulid${includeDeleted ? "" : " AND p.deleted_at IS NULL"}`, [auth.user_id, id]);
  if (!rows[0]) throw unavailable();
  return rows[0];
}
export async function organizationAccess(tx: TransactionSQL, auth: Session, id: string) {
  return organizationAccessForActor(tx, { userId: auth.user_id, assertCurrent: current => assertCurrentSession(current, auth) }, id);
}
type ProjectAuthority = {
  userId: string;
  assertCurrent(tx: TransactionSQL): Promise<void>;
};

export async function organizationAccessForActor(tx: TransactionSQL, actor: ProjectAuthority, id: string) {
  await tx`SELECT id FROM organizations WHERE id=${id} FOR UPDATE`;
  await actor.assertCurrent(tx);
  const [membership] = await tx`SELECT role FROM organization_memberships WHERE organization_id=${id} AND user_id=${actor.userId} FOR UPDATE`;
  await actor.assertCurrent(tx);
  if (!membership) throw new ApiError(403, "This Organization is unavailable.");
  return membership.role as string;
}

export async function projectAccess(tx: TransactionSQL, auth: Session, id: string, manage: boolean | "owner" = false, includeDeleted = false) {
  return projectAccessForActor(tx, {
    userId: auth.user_id,
    assertCurrent: current => assertCurrentSession(current, auth),
  }, id, { manage, includeDeleted });
}

/** The caller locks its own credential before entering the existing tenant lock order. */
export async function projectAccessForActor(
  tx: TransactionSQL,
  actor: ProjectAuthority,
  id: string,
  { manage = false, includeDeleted = false, organizationId }: {
    manage?: boolean | "owner";
    includeDeleted?: boolean;
    organizationId?: string;
  } = {},
) {
  // All Project mutations and recovery reads lock Organization before memberships and Project.
  // This prevents two actors locking each other's membership during concurrent transfers.
  const projects = await tx`SELECT organization_id::text FROM projects WHERE id=${id}`;
  if (!projects[0] || (organizationId && projects[0].organization_id !== organizationId)) throw unavailable();
  await tx`SELECT id FROM organizations WHERE id=${projects[0].organization_id} FOR UPDATE`;
  await actor.assertCurrent(tx);
  const memberships = await tx`SELECT role FROM organization_memberships WHERE organization_id=${projects[0].organization_id} AND user_id=${actor.userId} FOR UPDATE`;
  if (!memberships[0]) throw unavailable();
  const rows = await tx`SELECT owner_id::text,deleted_at FROM projects WHERE id=${id} FOR UPDATE`;
  if (!rows[0] || (!includeDeleted && rows[0].deleted_at)) throw unavailable();
  const direct = await tx`SELECT role FROM project_memberships WHERE project_id=${id} AND user_id=${actor.userId} FOR UPDATE`;
  await actor.assertCurrent(tx);
  if (memberships[0].role !== "admin" && !direct[0]) throw unavailable();
  const ownerAccess = memberships[0].role === "admin" || rows[0].owner_id === actor.userId;
  if (manage && !ownerAccess && (manage === "owner" || direct[0]?.role !== "admin")) {
    if (rows[0].deleted_at) throw unavailable();
    throw new ApiError(403, "You do not have permission to change this Project.");
  }
  return await readProject(tx, { user_id: actor.userId }, id, includeDeleted);
}
function identity(body: Record<string, unknown>, creating: boolean) {
  const name = value(body, "name").trim();
  const slug = value(body, "slug").trim().toLowerCase();
  const description = value(body, "description");
  const fields: Record<string, string> = {};
  if (!name || name.length > 120) fields.name = "Enter a Project name of 1–120 characters.";
  if (creating && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 63)) fields.slug = "Use 2–63 lowercase letters, numbers, and single hyphens.";
  if (body.description !== undefined && typeof body.description !== "string") fields.description = "Enter text for the description.";
  if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
  return { name, slug, description };
}
function revision(body: Record<string, unknown>) {
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) throw new ApiError(422, "Refresh this Project before saving.", { revision: "A current revision is required." });
  return Number(body.revision);
}
function conflict(error: unknown): never {
  if ((error as { errno?: string }).errno === "23505") {
    const name = (error as { constraint?: string }).constraint === "projects_name_unique";
    throw new ApiError(409, name ? "A Project with this name already exists in this Organization." : "This Project URL is already in use.", name ? { name: "Choose another Project name." } : { slug: "Choose another URL slug." });
  }
  throw error;
}
export async function projectAudit(tx: TransactionSQL, auth: Session, project: Record<string, unknown>, operation: string, summary: object) {
  await audit(tx, auth.user_id, String(project.organizationId), String(project.id), operation, summary, String(project.id));
}

/** Insert the Project and its owner after the caller has locked Organization access. */
export async function insertProjectForActor(
  tx: TransactionSQL, userId: string, organizationId: string,
  proposal: { name: string; slug: string; description: string },
) {
  try {
    const [row] = await tx`INSERT INTO projects(organization_id,owner_id,name,slug,description)
      VALUES (${organizationId},${userId},${proposal.name},${proposal.slug},${proposal.description}) RETURNING id::text`;
    const id = row.id as string;
    await tx`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${id},${organizationId},${userId},'owner')`;
    const project = await readProject(tx, { user_id: userId }, id);
    await audit(tx, userId, organizationId, id, "project.created",
      { name: proposal.name, slug: proposal.slug, ownerId: userId }, id);
    return project;
  } catch (error) { return conflict(error); }
}
export async function projectRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const collection = /^\/api\/organizations\/([^/]+)\/projects$/.exec(url.pathname);
  const detail = /^\/api\/projects\/([^/]+)(?:\/(settings|slug))?$/.exec(url.pathname);
  const operation = /^\/api\/organizations\/([^/]+)\/project-operations\/([^/]+)$/.exec(url.pathname);
  if (!collection && !detail && !operation) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET" && operation) {
    const organizationId = requiredId(operation[1]!);
    if (!operationPattern.test(operation[2]!)) throw new ApiError(404, "This Project operation is unavailable.");
    const project = await authenticatedMutation(db, auth, async tx => {
      await tx`SELECT id FROM organizations WHERE id=${organizationId} FOR UPDATE`;
      await assertCurrentSession(tx, auth);
      const membership = await tx`SELECT role FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${auth.user_id} FOR UPDATE`;
      if (!membership[0]) throw new ApiError(404, "This Project operation is unavailable.");
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:${operation[2]!}`},0))`;
      await assertCurrentSession(tx, auth);
      const rows = await tx`SELECT op.project_id::text,p.organization_id::text,p.deleted_at FROM project_create_operations op LEFT JOIN projects p ON p.id=op.project_id
        WHERE op.actor_id=${auth.user_id} AND op.operation_id=${operation[2]!}`;
      if (rows[0] && !rows[0].project_id) throw new ApiError(410, "This Project operation is no longer available. Start a new operation.");
      if (!rows[0] || rows[0].organization_id !== organizationId || rows[0].deleted_at) throw new ApiError(404, "This Project operation is unavailable.");
      return await readProject(tx, auth, rows[0].project_id);
    });
    return respond({ project });
  }
  if (request.method === "GET" && collection) {
    const organizationId = requiredId(collection[1]!);
    const q = (url.searchParams.get("q") || "").trim();
    const role = url.searchParams.get("role") || "all";
    const sort = url.searchParams.get("sort") || "updated";
    const status = url.searchParams.get("status") || "active";
    const overview = url.searchParams.get("overview");
    if (overview !== null && overview !== "1") throw new ApiError(422, "Choose a valid Project overview.");
    const page = Number(url.searchParams.get("page") || 1);
    const pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (!["all", "owner", "project_admin", "member"].includes(role) || !["updated", "name"].includes(sort) || !["active", "deleted"].includes(status) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid collection filters and pagination.");
    const result = await authenticatedMutation(db, auth, async tx => {
      await organizationAccess(tx, auth, organizationId);
      const state = status === "active" ? "p.deleted_at IS NULL" : "p.deleted_at IS NOT NULL AND (om.role='admin' OR p.owner_id=$1::ulid)";
      const filter = ` AND p.organization_id=$2::ulid AND ${state} AND (position(lower($3) in lower(p.name))>0 OR position(lower($3) in lower(p.description))>0)
        AND ($4='all' OR ($4='owner' AND p.owner_id=$1::ulid) OR ($4='project_admin' AND pm.role='admin') OR ($4='member' AND pm.role='member'))`;
      const allRows = await tx.unsafe(`SELECT count(*)::int AS count FROM (${projectSelect} AND p.organization_id=$2::ulid AND ${state}) authorized`, [auth.user_id, organizationId]);
      const matched = await tx.unsafe(`SELECT count(*)::int AS count FROM (${projectSelect}${filter}) authorized`, [auth.user_id, organizationId, q, role]);
      const effectivePage = Math.min(page, Math.max(1, Math.ceil(matched[0].count / pageSize)));
      const order = sort === "name" ? "lower(p.name) ASC" : overview === "1" && status === "active"
        ? "coalesce((SELECT max(c.updated_at) FROM contents c WHERE c.project_id=p.id AND c.organization_id=p.organization_id AND c.deleted_at IS NULL),p.updated_at) DESC"
        : "p.updated_at DESC";
      const items = await tx.unsafe(`${projectSelect}${filter} ORDER BY ${order},p.id ASC LIMIT $5 OFFSET $6`, [auth.user_id, organizationId, q, role, pageSize, (effectivePage - 1) * pageSize]);
      const summaries = overview === "1" && status === "active"
        ? await projectCollectionSummaries(tx, organizationId, items.map((item: {id: string}) => item.id)) : null;
      await assertCurrentSession(tx, auth);
      return { items: summaries ? items.map((item: Record<string, unknown> & {id: string}) => ({ ...item, overview: summaries.get(item.id) })) : items,
        total: matched[0].count, totalAll: allRows[0].count, page: effectivePage, pageSize };
    });
    return respond(result);
  }
  if (request.method === "GET" && detail && !detail[2]) return respond({ project: await authenticatedMutation(db, auth, tx => projectAccess(tx, auth, requiredId(detail[1]!))) });
  if (request.method !== "POST") throw new ApiError(404, "This endpoint is unavailable.");
  if (operation) throw new ApiError(404, "This endpoint is unavailable.");
  const body = await jsonBody(request, origin);
  if (collection) {
    const organizationId = requiredId(collection[1]!);
    const proposal = identity(body, true);
    const operationId = value(body, "operationId");
    if (body.operationId !== undefined && !operationPattern.test(operationId)) throw new ApiError(422, "The operation identity is invalid.");
    try {
      const result = await authenticatedMutation(db, auth, async tx => {
        await organizationAccess(tx, auth, organizationId);
        if (operationId) {
          // Actor-scoped operation lock also covers retries from different sessions.
          await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:${operationId}`},0))`;
          await assertCurrentSession(tx, auth);
          const prior = await tx`SELECT project_id::text,proposal FROM project_create_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}`;
          if (prior[0]) {
            if (!prior[0].project_id) throw new ApiError(410, "This Project operation is no longer available. Start a new operation.");
            const old = prior[0].proposal;
            if (old.organizationId !== organizationId || old.name !== proposal.name || old.slug !== proposal.slug || old.description !== proposal.description) throw new ApiError(409, "This operation was already used for a different Project. Refresh before retrying.");
            return { project: await readProject(tx, auth, prior[0].project_id), replayed: true };
          }
        }
        const project = await insertProjectForActor(tx, auth.user_id, organizationId, proposal);
        if (operationId) await tx`INSERT INTO project_create_operations(actor_id,operation_id,project_id,proposal) VALUES (${auth.user_id},${operationId},${project.id},${JSON.stringify({ organizationId, ...proposal })}::text::jsonb)`;
        return { project, replayed: false };
      });
      return respond({ project: result.project }, result.replayed ? 200 : 201);
    } catch (error) { conflict(error); }
  }
  const id = requiredId(detail![1]!);
  if (!detail![2]) throw new ApiError(404, "This endpoint is unavailable.");
  const proposedRevision = revision(body);
  const proposal = detail![2] === "settings" ? identity(body, false) : null;
  const slug = value(body, "slug").trim().toLowerCase();
  if (!proposal) {
    if (body.confirmation !== true) throw new ApiError(422, "Confirm the URL change before saving.", { confirmation: "Confirmation is required." });
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 63) throw new ApiError(422, "Check the highlighted fields.", { slug: "Use 2–63 lowercase letters, numbers, and single hyphens." });
  }
  try {
    const result = await authenticatedMutation(db, auth, async tx => {
      const before = await projectAccess(tx, auth, id, proposal ? true : "owner");
      if (before.revision !== proposedRevision) throw new ApiError(409, "This Project changed. Review the current values before saving again.", undefined, { project: before });
      const updated = proposal
        ? await tx`UPDATE projects SET name=${proposal.name},description=${proposal.description},revision=revision+1,updated_at=clock_timestamp() WHERE id=${id} AND revision=${proposedRevision} RETURNING id`
        : await tx`UPDATE projects SET slug=${slug},revision=revision+1,updated_at=clock_timestamp() WHERE id=${id} AND revision=${proposedRevision} RETURNING id`;
      if (!updated[0]) throw new ApiError(409, "This Project changed. Review its current values.", undefined, { project: await readProject(tx, auth, id) });
      const project = await readProject(tx, auth, id);
      await projectAudit(tx, auth, project, proposal ? "project.settings.updated" : "project.slug.updated", proposal ? { before: { name: before.name, description: before.description }, after: { name: project.name, description: project.description } } : { before: before.slug, after: project.slug });
      return project;
    });
    return respond({ project: result });
  } catch (error) { conflict(error); }
}
