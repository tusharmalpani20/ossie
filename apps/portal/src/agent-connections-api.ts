import { useEffect, useRef, useState } from "react";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import {
  serializeConnectionProposal, serializePersonalTokenProposal,
  type ConnectionProposal, type PersonalTokenProposal,
} from "@ossie/mcp/management";
import { api, ApiError } from "./api";

export const agentConnectionsPath = "/account/agent-connections";
export const agentConnectionsApi = "/api/account/agent-connections";
export type AuthorizationState = "authorized" | "expired" | "revoked";
export type ListedAgentConnection = {
  id: string; name: string; agentLabel: string; revision: number; policyVersion: number; revoked: boolean;
  organization: { id: string; name: string } | null; endpoint: string;
  authorizationState: AuthorizationState | null;
};
export type AgentSignInPage = {
  authorizations: { id: string; clientName: string; state: AuthorizationState; expiresAt: string; policyVersion: number }[];
  authorizationCursor: string | null;
};
export type AgentConnection = Omit<ListedAgentConnection, "authorizationState"> & AgentSignInPage & {
  policy: ConnectionPolicy | null; unavailableProjects: number;
};
export type PersonalToken = {
  id: string; label: string; suffix: string; expiresAt: string; revokedAt: string | null; replacesId: string | null;
};
export type ApprovalCredentialPage = {
  credentials: { id: string; kind: "oauth" | "pat"; label: string; suffix: string | null; expiresAt: string }[];
  nextCursor: string | null;
};
export const agentSignInReference = (id: string) => id.slice(-8);
export type ManagementReceipt = {
  connectionId: string; action: string; revision?: number; tokenId?: string; authorizationId?: string;
};
type Command = { proposal: ConnectionProposal } | { connectionId: string; proposal: PersonalTokenProposal };
type Expected = { operationId: string; digest: string; action: string; connectionId?: string; actorId: string };
type Result =
  | { status: "committed"; proposalDigest: string; receipt: ManagementReceipt; secret?: string; secretUnavailable?: true }
  | { status: "absent" | "pending" | "gone" };
type Locked = { phase: "sending" | "checking" | "unknown"; expected?: Expected; message?: string };
type Settled = { receipt: ManagementReceipt; secret?: string; secretUnavailable: boolean };
type ManagementFailure = { message: string; code?: "approval_credentials_changed" | "approval_policy_changed" };

const recoveryKey = "ossie.agent-connection-recovery";
const managementRequestTimeout = 15_000;

export function listApprovalCredentials(connectionId: string, cursor: string | null, signal: AbortSignal) {
  const query = cursor ? "?" + new URLSearchParams({ cursor }) : "";
  return api<ApprovalCredentialPage>(`${agentConnectionsApi}/${connectionId}/approval-credentials${query}`, undefined,
    AbortSignal.any([signal, AbortSignal.timeout(managementRequestTimeout)]));
}

function retain(expected: Expected | null) {
  try {
    if (expected) sessionStorage.setItem(recoveryKey, JSON.stringify(expected));
    else sessionStorage.removeItem(recoveryKey);
  } catch { /* Exact checking remains available for this page visit. */ }
}
function recover(actorId: string): Expected | undefined {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(recoveryKey) ?? "null");
    if (!stored || typeof stored !== "object") return;
    const item = stored as Partial<Expected>;
    if (item.actorId === actorId && /^[0-9a-f-]{36}$/i.test(item.operationId ?? "") &&
      /^[0-9a-f]{64}$/.test(item.digest ?? "") && typeof item.action === "string") return item as Expected;
    retain(null);
  } catch { /* Discard unavailable or invalid storage. */ }
}

async function expectedOperation(actorId: string, value: Command): Promise<Expected> {
  const proposal = value.proposal;
  const exact = "connectionId" in value
    ? serializePersonalTokenProposal(value.connectionId, value.proposal)
    : serializeConnectionProposal(value.proposal);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(exact));
  return {
    operationId: crypto.randomUUID(), digest: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join(""),
    action: proposal.action, actorId,
    connectionId: "connectionId" in value ? value.connectionId : "connectionId" in proposal ? proposal.connectionId : undefined,
  };
}

function matches(result: Extract<Result, { status: "committed" }>, expected: Expected) {
  const { receipt } = result;
  return result.proposalDigest === expected.digest && receipt?.action === expected.action &&
    /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(receipt.connectionId) &&
    (!expected.connectionId || receipt.connectionId === expected.connectionId);
}

/** Mutations send once. An uncertain response can only be reconciled by reading its receipt. */
export function useAgentConnectionOperation(actorId: string, onSettled: (result: Settled) => void) {
  const [locked, setLocked] = useState<Locked | null>(() => {
    const expected = recover(actorId);
    return expected ? { phase: "unknown", expected, message: "Check the result of your previous change." } : null;
  });
  const active = useRef(locked);
  const mounted = useRef(true);
  const [error, setError] = useState<ManagementFailure | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const transition = (value: Locked | null) => {
    active.current = value;
    if (mounted.current) setLocked(value);
  };
  function settle(result: Extract<Result, { status: "committed" }>, expected: Expected) {
    if (!matches(result, expected)) {
      transition(null);
      retain(null);
      setError({ message: "The receipt did not match this change. Refresh before making another change." });
      return;
    }
    transition(null);
    retain(null);
    onSettled({ receipt: result.receipt, secret: result.secret, secretUnavailable: result.secretUnavailable === true });
  }
  async function submit(value: Command) {
    if (active.current) return;
    transition({ phase: "sending" });
    setError(null);
    let expected: Expected;
    try { expected = await expectedOperation(actorId, value); }
    catch {
      transition(null);
      if (mounted.current) setError({ message: "Check the settings and use a secure Ossie connection." });
      return;
    }
    if (!mounted.current) return;
    retain(expected);
    const path = "connectionId" in value ? `${agentConnectionsApi}/${value.connectionId}/tokens` : agentConnectionsApi;
    try {
      const result = await api<Result>(path, { operationId: expected.operationId, proposal: value.proposal },
        AbortSignal.timeout(managementRequestTimeout));
      if (!mounted.current) return;
      if (result?.status === "committed" && matches(result, expected)) settle(result, expected);
      else transition({ phase: "unknown", expected, message: "The result could not be confirmed. Check status." });
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        transition(null);
        retain(null);
        const code = cause.data.code;
        setError({ message: cause.message, ...(cause.status === 409 &&
          (code === "approval_credentials_changed" || code === "approval_policy_changed") ? { code } : {}) });
      } else transition({ phase: "unknown", expected, message: "Ossie could not confirm the change. Check status." });
    }
  }
  async function check() {
    const expected = active.current?.phase === "unknown" ? active.current.expected : null;
    if (!expected) return;
    transition({ phase: "checking", expected });
    try {
      const result = await api<Result>(`${agentConnectionsApi}/operations/${expected.operationId}`, undefined,
        AbortSignal.timeout(managementRequestTimeout));
      if (!mounted.current) return;
      if (result?.status === "committed") {
        // Status responses may recover metadata only. A secret is accepted
        // exclusively from the initial successful issuance response.
        settle({ ...result, secret: undefined }, expected);
      } else if (result?.status === "absent" || result?.status === "gone") {
        transition(null);
        retain(null);
        setError({ message: result.status === "absent"
          ? "No completed change was found. Review the settings before starting a new change."
          : "The recovery period ended. Refresh the connection before making another change." });
      } else transition({ phase: "unknown", expected, message: result?.status === "pending"
        ? "This change is still in progress. Check again." : "The result could not be confirmed. Check again." });
    } catch (cause) {
      if (mounted.current) transition({ phase: "unknown", expected, message: cause instanceof Error ? cause.message : "Check again." });
    }
  }
  return { locked, error, clearError: () => setError(null), submit, check };
}
