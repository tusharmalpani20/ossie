export type OrganizationRole = "admin" | "member";
export type OrganizationMember = {
  userId: string;
  name: string;
  email: string;
  role: OrganizationRole;
  status: "active";
  joinedAt: string;
  ownedProjectCount: number;
};
export type OwnedProject = {
  id: string;
  name: string;
  slug: string;
  deletedAt?: string | null;
};
export type OrganizationMemberPage = {
  organization: { id: string; name: string };
  actorUserId: string;
  items: OrganizationMember[];
  total: number;
  totalAll: number;
  adminCount: number;
  page: number;
  pageSize: number;
};
export type OrganizationMemberDetail = {
  organization: { id: string; name: string };
  actorUserId: string;
  member: OrganizationMember | null;
  ownedProjects: OwnedProject[];
  ownedProjectCount: number;
  ownedProjectsTotal: number;
  adminCount: number;
};
export type OrganizationMemberActionKind = "role" | "remove";
export type OrganizationAuthority = "admin" | "member" | "denied";
export const organizationMemberError = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
