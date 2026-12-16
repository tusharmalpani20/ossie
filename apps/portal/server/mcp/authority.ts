import { canManageProjectContent, type ProjectRole } from "@ossie/shared";
import type { TransactionSQL } from "bun";
import {
  narrowConnectionPolicy,
  permitsProjectCreation,
  permitsProjectTool,
  type Capability,
  type ConnectionPolicy,
  type ToolId,
} from "@ossie/mcp/policy";
import { ApiError } from "../core";
import { organizationAccessForActor, projectAccessForActor } from "../projects";

export type AuthorizationLineage =
  | { kind: "oauth"; authorizationId: string; familyId: string; clientId: string }
  | { kind: "pat"; authorizationId: string; credentialId: string };

export type LockedMcpAuthority = {
  userId: string;
  connectionId: string;
  resource: string;
  lineage: AuthorizationLineage;
  configured: ConnectionPolicy;
  /** The initial issuance ceiling or the latest explicit portal approval. */
  issued: ConnectionPolicy;
  remaining: ConnectionPolicy;
  assertCurrent(tx: TransactionSQL): Promise<void>;
};

export function effectiveMcpPolicy(authority: LockedMcpAuthority): ConnectionPolicy {
  return narrowConnectionPolicy(
    narrowConnectionPolicy(authority.issued, authority.remaining),
    authority.configured,
  );
}

export async function mcpProjectCreationAccess(tx: TransactionSQL, authority: LockedMcpAuthority, policy = effectiveMcpPolicy(authority)) {
  if (!permitsProjectCreation(policy)) throw new ApiError(403, "Project creation requires All projects and Project creation access.");
  await organizationAccessForActor(tx, authority, policy.organizationId);
}

export async function mcpProjectAccess(
  tx: TransactionSQL,
  authority: LockedMcpAuthority,
  tool: ToolId,
  projectId: string,
  requiredSource: readonly Capability[],
) {
  const policy = effectiveMcpPolicy(authority);
  const unavailable = () => new ApiError(404, "This Project is unavailable.");
  if (policy.projects.mode === "selected" && !policy.projects.projectIds.includes(projectId)) {
    throw unavailable();
  }
  if (!policy.tools.includes(tool)) throw unavailable();

  const project = await projectAccessForActor(
    tx, authority, projectId, { organizationId: policy.organizationId },
  );
  const canManage = canManageProjectContent(project.role);
  if (!permitsProjectTool(policy, tool, { projectId, organizationId: policy.organizationId, canManage }, requiredSource)) {
    throw unavailable();
  }
  return { id: projectId, organizationId: policy.organizationId, role: project.role as ProjectRole };
}
