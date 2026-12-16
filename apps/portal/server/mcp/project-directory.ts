import { canManageProjectContent, type ProjectRole } from "@ossie/shared";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { mcpScreenshotMaxBytes } from "@ossie/mcp/contracts";
import { permitsProjectTool } from "@ossie/mcp/policy";
import { ApiError } from "../core";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";

function stamp(secret: string, value: string) {
  return createHmac("sha256", secret).update(value).digest();
}

function cursorBinding(authority: LockedMcpAuthority, query: string) {
  return JSON.stringify([
    authority.userId, authority.connectionId, authority.lineage.authorizationId,
    effectiveMcpPolicy(authority), query,
  ]);
}

function decodeCursor(cursor: string, secret: string, binding: string) {
  const match = /^([0-7][0-9A-HJKMNP-TV-Z]{25})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  if (!match) throw new ApiError(422, "This Project cursor is invalid.");
  const expected = stamp(secret, JSON.stringify([binding, match[1]]));
  const supplied = Buffer.from(match[2], "base64url");
  if (supplied.byteLength !== expected.byteLength || !timingSafeEqual(supplied, expected)) {
    throw new ApiError(422, "This Project cursor is invalid.");
  }
  return match[1];
}

function encodeCursor(id: string, secret: string, binding: string) {
  return `${id}.${stamp(secret, JSON.stringify([binding, id])).toString("base64url")}`;
}

export async function mcpListProjects(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<"list_projects">, secret: string,
) {
  const policy = effectiveMcpPolicy(authority);
  if (!policy.tools.includes("list_projects") || !policy.capabilities.includes("connection:read")) {
    throw new ApiError(403, "This connection cannot list Projects.");
  }
  const query = input.query?.trim() ?? "";
  const binding = cursorBinding(authority, query);
  const cursor = input.cursor ? decodeCursor(input.cursor, secret, binding) : null;
  const limit = input.limit ?? 25;
  const selected = policy.projects.mode === "selected" ? JSON.stringify(policy.projects.projectIds) : null;
  const rows = await tx`SELECT p.id::text,p.name,
      CASE WHEN om.role='admin' THEN 'admin' WHEN p.owner_id=${authority.userId} THEN 'owner' WHEN pm.role='admin' THEN 'project_admin' ELSE 'member' END AS role
    FROM projects p
    JOIN organization_memberships om ON om.organization_id=p.organization_id AND om.user_id=${authority.userId}
    LEFT JOIN project_memberships pm ON pm.project_id=p.id AND pm.user_id=${authority.userId}
    WHERE p.organization_id=${policy.organizationId} AND p.deleted_at IS NULL
      AND (om.role='admin' OR pm.user_id IS NOT NULL)
      AND (${selected}::text IS NULL OR p.id::text IN (SELECT jsonb_array_elements_text(${selected}::text::jsonb)))
      AND (${cursor}::ulid IS NULL OR p.id<${cursor}::ulid)
      AND (${query}='' OR strpos(lower(p.name),lower(${query}))>0)
    ORDER BY p.id DESC LIMIT ${limit + 1}` as { id: string; name: string; role: ProjectRole }[];
  await authority.assertCurrent(tx);
  return {
    projects: rows.slice(0, limit),
    nextCursor: rows.length > limit ? encodeCursor(rows[limit - 1].id, secret, binding) : null,
  };
}

export async function mcpConnectionInfo(tx: TransactionSQL, authority: LockedMcpAuthority, projectId?: string) {
  const policy = effectiveMcpPolicy(authority);
  if (!policy.tools.includes("get_connection_info") || !policy.capabilities.includes("connection:read")) {
    throw new ApiError(403, "This connection cannot read its configuration.");
  }
  const [entry] = await tx`SELECT c.name,c.policy_version,u.name AS display_name,
      om.role,o.id::text AS organization_id,o.name AS organization_name
    FROM mcp_connections c JOIN users u ON u.id=c.owner_id
    LEFT JOIN organization_memberships om ON om.organization_id=c.organization_id AND om.user_id=c.owner_id
    LEFT JOIN organizations o ON o.id=om.organization_id
    WHERE c.id=${authority.connectionId} AND c.owner_id=${authority.userId}`;
  if (!entry) throw new ApiError(404, "This Agent Connection is unavailable.");
  await authority.assertCurrent(tx);
  const project = projectId ? await mcpProjectAccess(tx, authority, "get_connection_info", projectId, []) : undefined;
  const projectTools = project && policy.tools.filter(tool => permitsProjectTool(policy, tool, {
    projectId: project.id, organizationId: project.organizationId, canManage: canManageProjectContent(project.role),
  }));
  return {
    ...(project && { project: { id: project.id, role: project.role, tools: projectTools } }),
    limits: { inlineScreenshotBytes: mcpScreenshotMaxBytes },
    editPrerequisites: { tool: "fetch", capability: "draft:read" },
    id: authority.connectionId, name: String(entry.name), displayName: String(entry.display_name),
    resource: authority.resource, deployment: new URL(authority.resource).origin,
    method: authority.lineage.kind, policyVersion: Number(entry.policy_version),
    organization: entry.role ? { id: String(entry.organization_id), name: String(entry.organization_name) } : null,
    projectMode: policy.projects.mode, tools: [...policy.tools], capabilities: [...policy.capabilities],
  };
}
