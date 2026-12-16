import type { SQL } from "bun";
import { ApiError, authenticatedMutation, jsonBody, requiredId, value, type Session } from "./core";
import { projectAccess, projectAudit, readProject } from "./projects";

const rosterSelect = `SELECT u.id::text AS "userId",u.name,u.email,pm.role,om.role AS "organizationRole",pm.created_at AS "joinedAt"
 FROM project_memberships pm JOIN users u ON u.id=pm.user_id
 JOIN organization_memberships om ON om.organization_id=pm.organization_id AND om.user_id=pm.user_id
 WHERE pm.project_id=$1::ulid`;
function pagination(url: URL) {
  const page = Number(url.searchParams.get("page") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) throw new ApiError(422, "Choose valid pagination.");
  return { page, pageSize, q: (url.searchParams.get("q") || "").trim() };
}
export async function projectMembershipRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/projects\/([^/]+)\/(members|member-candidates|ownership)(?:\/([^/]+)(?:\/(remove|role))?)?$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const projectId = requiredId(route[1]!);
  const section = route[2]!;
  const targetPath = route[3];
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET" && section === "members" && targetPath && !route[4]) {
    const targetId = requiredId(targetPath);
    const result = await authenticatedMutation(db, auth, async tx => {
      const project = await projectAccess(tx, auth, projectId);
      const rows = await tx.unsafe(`${rosterSelect} AND pm.user_id=$2::ulid`, [projectId, targetId]);
      return { project, member: rows[0] || null };
    });
    return respond(result);
  }
  if (request.method === "GET" && !targetPath && ["members", "member-candidates"].includes(section)) {
    const { page, pageSize, q } = pagination(url);
    const kind = url.searchParams.get("kind") || "add";
    if (section === "member-candidates" && !["add", "transfer"].includes(kind)) throw new ApiError(422, "Choose a valid candidate list.");
    const result = await authenticatedMutation(db, auth, async tx => {
      const access = section === "members" ? false : kind === "transfer" ? "owner" : true;
      const project = await projectAccess(tx, auth, projectId, access);
      const base = section === "members" ? rosterSelect : `SELECT u.id::text AS "userId",u.name,u.email,om.role AS "organizationRole"
        FROM organization_memberships om JOIN users u ON u.id=om.user_id
        LEFT JOIN project_memberships pm ON pm.project_id=$1::ulid AND pm.user_id=om.user_id
        WHERE om.organization_id=$2::ulid AND ${kind === "add" ? "om.role='member' AND pm.user_id IS NULL" : "om.user_id<>$3::ulid"}`;
      const parameters = section === "members" ? [projectId] : kind === "add" ? [projectId, project.organizationId] : [projectId, project.organizationId, project.owner.id];
      const all = await tx.unsafe(`SELECT count(*)::int AS count FROM (${base}) members`, parameters);
      const searchParameter = parameters.length + 1;
      const filtered = `${base} AND (position(lower($${searchParameter}) in lower(u.name))>0 OR position(lower($${searchParameter}) in lower(u.email))>0)`;
      const filteredParameters = [...parameters, q];
      const total = await tx.unsafe(`SELECT count(*)::int AS count FROM (${filtered}) members`, filteredParameters);
      const effectivePage = Math.min(page, Math.max(1, Math.ceil(total[0].count / pageSize)));
      const items = await tx.unsafe(`${filtered} ORDER BY ${section === "members" ? "CASE pm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END," : ""}lower(u.name),u.id
        LIMIT $${searchParameter + 1} OFFSET $${searchParameter + 2}`, [...filteredParameters, pageSize, (effectivePage - 1) * pageSize]);
      return { project, items, total: total[0].count, totalAll: all[0].count, page: effectivePage, pageSize };
    });
    return respond(result);
  }
  if (request.method !== "POST" || section === "member-candidates" || (section === "ownership" && targetPath) || (section === "members" && targetPath && !route[4])) throw new ApiError(404, "This endpoint is unavailable.");
  const body = await jsonBody(request, origin);
  const targetId = requiredId(targetPath || value(body, "userId"));
  const expectedOwnerId = section === "ownership" ? requiredId(value(body, "expectedOwnerId")) : null;
  const action = section === "ownership" ? "transfer" : route[4] ?? "add";
  const role = action === "add" && body.role === undefined ? "member" : value(body, "role");
  const expectedRole = body.expectedRole;
  if ((action === "add" || action === "role") && role !== "member" && role !== "admin") {
    throw new ApiError(422, "Choose Project Member or Project Admin.");
  }
  if ((action === "role" || (action === "remove" && expectedRole !== undefined))
    && expectedRole !== "member" && expectedRole !== "admin") {
    throw new ApiError(422, "Review the current Project role before continuing.");
  }
  const ownerOnly = action === "transfer" || action === "role" || (action === "add" && role === "admin");
  const project = await authenticatedMutation(db, auth, async tx => {
    const before = await projectAccess(tx, auth, projectId, ownerOnly ? "owner" : true);
    const candidates = await tx`SELECT role FROM organization_memberships WHERE organization_id=${before.organizationId} AND user_id=${targetId} FOR UPDATE`;
    if (!candidates[0]) throw new ApiError(404, "This member is unavailable.");
    const direct = await tx`SELECT role FROM project_memberships WHERE project_id=${projectId} AND user_id=${targetId} FOR UPDATE`;
    let operation: string;
    let summary: object;
    if (action === "transfer") {
      if (before.owner.id !== expectedOwnerId) throw new ApiError(409, "The Project Owner changed. Review the current Owner before transferring.", undefined, { project: before });
      if (targetId === before.owner.id) throw new ApiError(409, "This person already owns the Project.");
      await tx`UPDATE project_memberships SET role='member' WHERE project_id=${projectId} AND user_id=${before.owner.id}`;
      await tx`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${projectId},${before.organizationId},${targetId},'owner')
        ON CONFLICT(project_id,user_id) DO UPDATE SET role='owner'`;
      await tx`UPDATE projects SET owner_id=${targetId} WHERE id=${projectId}`;
      operation = "project.ownership.transferred";
      summary = { previousOwnerId: before.owner.id, ownerId: targetId, previousOwnerRole: "member" };
    } else if (action === "remove" || action === "role") {
      if (before.role === "project_admin" && (direct[0]?.role !== "member" || candidates[0].role === "admin")) {
        throw new ApiError(403, "Project Admins can only remove Project Members.");
      }
      if (targetId === before.owner.id) throw new ApiError(409, "Transfer ownership before changing the Project Owner's membership.");
      if (!direct[0]) throw new ApiError(409, "This person is no longer a direct Project Member. Refresh the roster.");
      const previousRole = direct[0].role;
      if (expectedRole !== undefined && previousRole !== expectedRole) {
        throw new ApiError(409, "This person's Project role changed. Refresh the roster before continuing.");
      }
      if (action === "role") {
        if (role === previousRole) throw new ApiError(409, "This person already has this Project role.");
        await tx`UPDATE project_memberships SET role=${role} WHERE project_id=${projectId} AND user_id=${targetId}`;
        operation = "project.member.role.changed";
        summary = { userId: targetId, previousRole, role };
      } else {
        await tx`DELETE FROM project_memberships WHERE project_id=${projectId} AND user_id=${targetId}`;
        operation = "project.member.removed";
        summary = { userId: targetId, previousRole };
      }
    } else {
      if (candidates[0].role === "admin") throw new ApiError(409, "This Organization Admin already has inherited Project access.");
      if (direct[0]) throw new ApiError(409, "This person is already a direct Project Member. Refresh the roster.");
      await tx`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${projectId},${before.organizationId},${targetId},${role})`;
      operation = "project.member.added";
      summary = { userId: targetId, role };
    }
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${projectId}`;
    const updated = await readProject(tx, auth, projectId);
    await projectAudit(tx, auth, updated, operation, summary);
    return updated;
  });
  return respond({ project });
}
