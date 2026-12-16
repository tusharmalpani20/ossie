import { projectRoleLabel } from "@ossie/shared";
import type { Project } from "./projects-api";

export type AssignableRole = "admin" | "member";
export type Member = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | AssignableRole;
  organizationRole: "admin" | "member";
  joinedAt: string;
};
export type Candidate = Pick<Member, "userId" | "name" | "email" | "organizationRole">;
export type MembershipPage<T> = {
  project: Project;
  items: T[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type MemberAction =
  | { kind: "add" }
  | { kind: "transfer" }
  | { kind: "remove"; member: Member }
  | { kind: "role"; member: Member; role: AssignableRole };

export const canAssignRoles = (project: Project) => project.role === "owner" || project.role === "admin";
export const roleName = (role: Member["role"]) =>
  projectRoleLabel(role === "admin" ? "project_admin" : role);
export const isRegularMember = (member: Member) =>
  member.role === "member" && member.organizationRole === "member";
export const failureMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
