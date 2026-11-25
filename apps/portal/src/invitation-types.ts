import { ApiError } from "./api";
export type Invitation = {
  id: string;
  recipientEmail?: string | null;
  emailState?: string | null;
  role: "admin" | "member";
  status: "ready" | "used" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string;
  creator: { id: string; name: string; email: string };
};
export type InvitationPage = {
  invitations: Invitation[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type InvitationOperation = {
  operationId: string;
  recipientEmail?: string;
  role: "admin" | "member";
  organizationId: string;
};
export const invitationDate = (date: string) => new Date(date).toLocaleString();
export const invitationExpiry = (date: string) =>
  new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const invitationRole = (role: string) =>
  role === "admin" ? "Admin" : "Member";
export function invitationEmailStatus(state: Invitation["emailState"]) {
  if (state === "accepted") return "Email sent";
  if (state === "failed") return "Email failed";
  if (state === "cancelled") return "Email cancelled";
  return "Email queued";
}
export const invitationError = (failure: unknown) =>
  failure instanceof Error ? failure.message : "The request failed. Try again.";
export const invitationUnknown = (failure: unknown) =>
  !(failure instanceof ApiError) ||
  failure.status === 0 ||
  failure.status >= 500;
export function readInvitationOperation(
  key: string,
  organizationId: string,
): InvitationOperation | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      value &&
      value.organizationId === organizationId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value.operationId,
      ) &&
      ["admin", "member"].includes(value.role) &&
      (value.recipientEmail === undefined || (typeof value.recipientEmail === "string" && value.recipientEmail.length <= 254))
    )
      return value;
    sessionStorage.removeItem(key);
    return null;
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* Storage may be disabled. */
    }
    return null;
  }
}
