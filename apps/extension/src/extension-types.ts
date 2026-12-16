import { type ProjectRole } from "@ossie/shared";
/** Safe broker responses only. Proofs and session credentials never reach the popup. */
export type Organization = {
  id: string;
  name: string;
  slug: string;
  role: "admin" | "member";
  internalTheme: string;
  /** Old stored destination/session shapes use the approved theme default until refreshed. */
  internalFontPair?: string;
};
export type Project = {
  id: string;
  name: string;
  slug: string;
  organizationId: string;
  role: ProjectRole;
  description?: string | null;
};
export type ConnectionState = {
  instance: null | {
    origin: string;
    label: string;
    id: string;
    protocolMajor: 1;
    capture: boolean;
  };
  user: null | { id: string; name: string; email: string };
  sessionExpiresAt: string | null;
  organization: Organization | null;
  project: Project | null;
  pendingSignIn: boolean;
  exchangeUnknown: boolean;
  signoutUnknown: boolean;
};
export type CollectionPage<T> = {
  items: T[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type Page<T> = CollectionPage<T>;
export function connectionError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The instance could not be reached. Try again.";
}
export function connectionStatus(error: unknown): number | undefined {
  return (error as { status?: number } | null)?.status;
}
