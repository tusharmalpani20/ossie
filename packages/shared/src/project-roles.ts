// Effective access includes inherited Organization Admin rights. The direct
// membership stored in project_memberships uses "admin" for Project Admin.
const labels = {
  admin: "Organization Admin",
  owner: "Project Owner",
  project_admin: "Project Admin",
  member: "Project Member",
} as const;

export type ProjectRole = keyof typeof labels;

export function isProjectRole(role: unknown): role is ProjectRole {
  return typeof role === "string" && Object.hasOwn(labels, role);
}

export function projectRoleLabel(role: ProjectRole): string {
  return labels[role];
}

export function canManageProjectContent(role: unknown): boolean {
  return role === "owner" || role === "project_admin" || role === "admin";
}
