import type { SQL, TransactionSQL } from "bun";
import {
  ApiError,
  assertCurrentSession,
  audit,
  authenticatedMutation,
  jsonBody,
  requiredId,
  value,
  type Session,
} from "./core";

const memberSelect = `SELECT u.id::text AS "userId",u.name,u.email,om.role,
  'active' AS status,om.created_at AS "joinedAt",
  (SELECT count(*)::int FROM projects p WHERE p.organization_id=om.organization_id AND p.owner_id=om.user_id) AS "ownedProjectCount"
  FROM organization_memberships om JOIN users u ON u.id=om.user_id WHERE om.organization_id=$1::ulid`;

async function administration(
  tx: TransactionSQL,
  auth: Session,
  organizationId: string,
) {
  const organizations = await tx`SELECT id::text,name FROM organizations WHERE id=${organizationId} FOR UPDATE`;
  await assertCurrentSession(tx, auth);
  const memberships = await tx`SELECT role FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${auth.user_id} FOR UPDATE`;
  if (!organizations[0] || !memberships[0]) {
    throw new ApiError(404, "This Organization is unavailable.");
  }
  if (memberships[0].role !== "admin") {
    throw new ApiError(403, "Only Organization Admins can manage members.");
  }
  const counts = await tx`SELECT count(*)::int AS count FROM organization_memberships WHERE organization_id=${organizationId} AND role='admin'`;
  return {
    organization: organizations[0],
    actorUserId: auth.user_id,
    adminCount: counts[0].count,
  };
}

async function readMember(
  tx: TransactionSQL,
  organizationId: string,
  userId: string,
) {
  const rows = await tx.unsafe(`${memberSelect} AND om.user_id=$2::ulid`, [
    organizationId,
    userId,
  ]);
  return rows[0] || null;
}

async function ownedProjects(
  tx: TransactionSQL,
  organizationId: string,
  userId: string,
  q = "",
  page = 1,
  pageSize = 25,
) {
  const all = await tx`SELECT count(*)::int AS count FROM projects WHERE organization_id=${organizationId} AND owner_id=${userId}`;
  const filter = `organization_id=$1::ulid AND owner_id=$2::ulid
    AND (position(lower($3) in lower(name))>0 OR position(lower($3) in lower(slug))>0)`;
  const matched = await tx.unsafe(`SELECT count(*)::int AS count FROM projects WHERE ${filter}`, [organizationId, userId, q]);
  const total = matched[0].count;
  const effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const items = await tx.unsafe(
    `SELECT id::text,name,slug,deleted_at AS "deletedAt" FROM projects WHERE ${filter} ORDER BY lower(name),id LIMIT $4 OFFSET $5`,
    [organizationId, userId, q, pageSize, (effectivePage - 1) * pageSize],
  );
  return { items, total, totalAll: all[0].count, page: effectivePage, pageSize };
}

function pagination(url: URL) {
  const q = (url.searchParams.get("q") || "").trim();
  const page = Number(url.searchParams.get("page") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) {
    throw new ApiError(422, "Choose valid member pagination.");
  }
  return { q, page, pageSize };
}

export async function organizationMemberRoutes(
  db: SQL,
  request: Request,
  auth: Session | null,
  origin?: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/organizations\/([^/]+)\/members(?:\/([^/]+)(?:\/(role|remove|owned-projects))?)?$/.exec(url.pathname);
  if (!route) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const organizationId = requiredId(route[1]!);
  const userId = route[2] ? requiredId(route[2]) : null;
  const respond = (data: unknown) =>
    Response.json(data, { headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET" && userId && route[3] === "owned-projects") {
    const { q, page, pageSize } = pagination(url);
    return respond(await authenticatedMutation(db, auth, async (tx) => {
      await administration(tx, auth, organizationId);
      return await ownedProjects(tx, organizationId, userId, q, page, pageSize);
    }));
  }
  if (request.method === "GET" && !route[3]) {
    if (userId) {
      return respond(
        await authenticatedMutation(db, auth, async (tx) => {
          const access = await administration(tx, auth, organizationId);
          const owned = await ownedProjects(tx, organizationId, userId);
          return {
            ...access,
            member: await readMember(tx, organizationId, userId),
            ownedProjects: owned.items,
            ownedProjectCount: owned.totalAll,
            ownedProjectsTotal: owned.totalAll,
          };
        }),
      );
    }
    const { q, page, pageSize } = pagination(url);
    const role = url.searchParams.get("role") || "all";
    const sort = url.searchParams.get("sort") || "name";
    if (
      !["all", "admin", "member"].includes(role) ||
      !["name", "joined"].includes(sort)
    ) {
      throw new ApiError(422, "Choose valid member filters and pagination.");
    }
    return respond(
      await authenticatedMutation(db, auth, async (tx) => {
        const access = await administration(tx, auth, organizationId);
        const all = await tx`SELECT count(*)::int AS count FROM organization_memberships WHERE organization_id=${organizationId}`;
        const filter = ` AND ($2='all' OR om.role=$2) AND (position(lower($3) in lower(u.name))>0 OR position(lower($3) in lower(u.email))>0)`;
        const totals = await tx.unsafe(
          `SELECT count(*)::int AS count FROM (${memberSelect}${filter}) members`,
          [organizationId, role, q],
        );
        const total = totals[0].count;
        const effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
        const items = await tx.unsafe(
          `${memberSelect}${filter} ORDER BY ${sort === "joined" ? "om.created_at DESC,u.id DESC" : "lower(u.name),u.id"} LIMIT $4 OFFSET $5`,
          [organizationId, role, q, pageSize, (effectivePage - 1) * pageSize],
        );
        return {
          ...access,
          items,
          total,
          totalAll: all[0].count,
          page: effectivePage,
          pageSize,
        };
      }),
    );
  }
  if (request.method !== "POST" || !userId || !["role", "remove"].includes(route[3] || "")) {
    throw new ApiError(404, "This endpoint is unavailable.");
  }
  const body = await jsonBody(request, origin);
  const role = value(body, "role");
  const expectedRole = value(body, "expectedRole");
  if (
    route[3] === "role" &&
    (!["admin", "member"].includes(role) || !["admin", "member"].includes(expectedRole))
  ) {
    throw new ApiError(422, "Choose a valid current and proposed member role.");
  }
  return respond(
    await authenticatedMutation(db, auth, async (tx) => {
      const access = await administration(tx, auth, organizationId);
      await tx`SELECT role FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${userId} FOR UPDATE`;
      const member = await readMember(tx, organizationId, userId);
      if (!member) throw new ApiError(404, "This member is unavailable.");
      if (route[3] === "role") {
        if (member.role !== expectedRole) {
          throw new ApiError(
            409,
            "This member's role changed. Review their current role before saving.",
            undefined,
            { member },
          );
        }
        if (member.role === role) {
          throw new ApiError(
            409,
            "This person already has this Organization role.",
            undefined,
            { member },
          );
        }
      }
      if (
        member.role === "admin" &&
        (route[3] === "remove" || role === "member") &&
        access.adminCount === 1
      ) {
        throw new ApiError(
          409,
          "The Organization must retain at least one Admin. Promote another member first.",
        );
      }
      if (route[3] === "role") {
        await tx`UPDATE organization_memberships SET role=${role} WHERE organization_id=${organizationId} AND user_id=${userId}`;
        await audit(tx, auth.user_id, organizationId, userId, "membership.role.changed", {
          userId,
          previousRole: member.role,
          role,
        });
        return { ok: true, userId, role, self: userId === auth.user_id };
      }
      const owned = await ownedProjects(tx, organizationId, userId);
      if (owned.totalAll) {
        throw new ApiError(
          409,
          "Transfer all owned Projects before removing this member.",
          undefined,
          {
            ownedProjects: owned.items,
            ownedProjectCount: owned.totalAll,
            ownedProjectsTotal: owned.totalAll,
          },
        );
      }
      const direct = await tx`DELETE FROM project_memberships WHERE organization_id=${organizationId} AND user_id=${userId} RETURNING project_id::text`;
      for (const membership of direct) {
        await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${membership.project_id}`;
      }
      await tx`DELETE FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${userId}`;
      // Sessions are global identities. Fresh tenant checks end this Organization's
      // access without locking another actor's session after its Organization.
      await audit(tx, auth.user_id, organizationId, userId, "membership.removed", {
        userId,
        previousRole: member.role,
        projectIds: direct.map((membership: { project_id: string }) => membership.project_id),
      });
      return { ok: true, userId, removed: true, self: userId === auth.user_id };
    }),
  );
}
