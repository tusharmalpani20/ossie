import { ApiError } from "./api";
import type { Project } from "./projects-api";
export type ProjectDependencies = {
  memberships: number;
  auditEvents: number;
  creationOperations: number;
  documents: number;
  demos: number;
  mediaAssets: number;
  captureSessions: number;
  draftHistory: number;
  publications: number;
  sharedLinks: number;
  analyticsEvents: number;
};
export type ProjectLifecycleState = {
  project: Project & {
    deletedAt: string | null;
    recoveryDeadline: string | null;
  };
  state: "active" | "deleted";
  dependencies: ProjectDependencies;
  canRestore: boolean;
};
export const lifecycleError = (failure: unknown) =>
  failure instanceof Error ? failure.message : "The request failed. Try again.";
export const lifecycleUnknown = (failure: unknown) =>
  !(failure instanceof ApiError) ||
  failure.status === 0 ||
  failure.status >= 500;
export const lifecycleDate = (value: string | null) =>
  value ? new Date(value).toLocaleString() : "Unavailable";
