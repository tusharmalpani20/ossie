import type { Project } from "./projects-api";

export type Member = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | "member";
  joinedAt: string;
};
export type Candidate = Pick<Member, "userId" | "name" | "email"> & {
  organizationRole: "admin" | "member";
};
export type MembershipPage<T> = {
  project: Project;
  items: T[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type MemberAction =
  { kind: "add" | "transfer" } | { kind: "remove"; member: Member };
export const failureMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
