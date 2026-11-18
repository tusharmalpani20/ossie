import { z } from "zod";
import { api } from "./api";

export const mcpSignOutRecoveryPath = "/account/security/sign-out-recovery";
const root = "/api/account/agent-connections/operations/";
const status = z.discriminatedUnion("status", [
  z.object({ status: z.literal("committed"), receipt: z.object({ action: z.literal("sign-out-everywhere") }) }),
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("absent") }),
  z.object({ status: z.literal("gone") }),
]);
const pending = new Map<string, string>();
const storageKey = (userId: string) => "ossie.mcp.sign-out." + userId;

export function pendingMcpSignOut(userId: string) {
  const inMemory = pending.get(userId);
  if (inMemory) return inMemory;
  try {
    const operation = sessionStorage.getItem(storageKey(userId));
    if (operation && z.uuid().safeParse(operation).success) return operation;
  } catch { /* The in-memory recovery still works when browser storage is unavailable. */ }
}

export function recordMcpSignOut(userId: string) {
  const operation = crypto.randomUUID();
  pending.set(userId, operation);
  try { sessionStorage.setItem(storageKey(userId), operation); } catch { /* Keep in-memory recovery. */ }
  return operation;
}

export function clearMcpSignOut(userId: string, operation: string) {
  if (pendingMcpSignOut(userId) !== operation) return;
  pending.delete(userId);
  try { sessionStorage.removeItem(storageKey(userId)); } catch { /* Storage may be disabled. */ }
}

export async function submitMcpSignOut(operationId: string, signal: AbortSignal) {
  const confirmation = status.parse(await api<unknown>("/api/account/sign-out-everywhere", { operationId },
    AbortSignal.any([signal, AbortSignal.timeout(15_000)])));
  if (confirmation.status !== "committed") throw new Error("Sign-out was not confirmed.");
}

export async function checkMcpSignOut(operationId: string, signal: AbortSignal) {
  return status.parse(await api<unknown>(root + operationId, undefined, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))).status;
}
