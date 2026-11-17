import type { SQL } from "bun";
import { z } from "zod";
import { lockAccountPassword } from "../account-password";
import { ApiError, assertCurrentSession, audit, jsonBody } from "../core";
import { extensionDigest } from "../extension-protocol";
import { portalSessionCookie, readPortalSession } from "../portal-session";
import { revokeMcpAccountCredentials } from "./account-revocation";
import { readReceipt, type McpManagementAdmission } from "./connection-management";

export const signOutEverywherePath = "/api/account/sign-out-everywhere";
const proposal = { action: "sign-out-everywhere" };
const digest = extensionDigest(JSON.stringify(proposal));
const command = z.strictObject({ operationId: z.uuid() });

export function createMcpSignOutEverywhere(db: SQL, origin: string, admission: McpManagementAdmission) {
  return async (request: Request) => {
    if (new URL(request.url).pathname !== signOutEverywherePath) return null;
    if (request.method !== "POST") throw new ApiError(405, "This request method is unavailable.");
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to continue.");
    return admission.run(actor.user_id, async () => {
      const parsed = command.safeParse(await jsonBody(request, origin));
      if (!parsed.success) throw new ApiError(422, "This sign-out request is invalid.");
      const { operationId } = parsed.data;
      const result = await db.begin(async tx => {
        // Issuers and the password change use this same account lock. Existing
        // extension approvals also lock their initiating portal session.
        await lockAccountPassword(tx, actor.user_id);
        const sessions = await tx`SELECT id::text,kind FROM sessions WHERE user_id=${actor.user_id} ORDER BY id FOR UPDATE` as { id: string; kind: string }[];
        if (!sessions.some(session => session.id === actor.id && session.kind === "portal")) {
          throw new ApiError(401, "Sign in to continue.");
        }
        await assertCurrentSession(tx, actor);
        const existing = await readReceipt(tx, actor, operationId);
        if (existing.status === "gone") throw new ApiError(410, "This operation’s recovery period has ended.");
        if (existing.status === "committed") {
          if (existing.proposalDigest !== digest) throw new ApiError(409, "This operation ID belongs to another change.");
          return { receipt: existing, clearCookie: false };
        }
        const extension = await tx`UPDATE extension_authorizations SET revoked_at=clock_timestamp()
          WHERE actor_id=${actor.user_id} AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id`;
        const mcp = await revokeMcpAccountCredentials(tx, actor.user_id);
        await tx`DELETE FROM mcp_oauth_sessions provider USING mcp_oauth_portal_bindings binding,sessions portal
          WHERE binding.provider_session_id=provider.id AND binding.portal_session_id=portal.id
          AND portal.user_id=${actor.user_id}`;
        await assertCurrentSession(tx, actor);
        // The current session is deliberately part of the terminal change.
        await tx`DELETE FROM sessions WHERE user_id=${actor.user_id}`;
        const receipt = { ...proposal, sessionsRevoked: sessions.length, extensionApprovalsRevoked: extension.length, mcpAuthorizationsRevoked: mcp };
        await tx`INSERT INTO mcp_connection_operations(owner_id,operation_id,proposal_digest,receipt,completed_at)
          VALUES (${actor.user_id},${operationId}::uuid,${digest},${JSON.stringify(receipt)}::text::jsonb,clock_timestamp())`;
        await audit(tx, actor.user_id, null, actor.user_id, "user.sessions.revoked", receipt);
        return { receipt: { status: "committed", proposalDigest: digest, receipt }, clearCookie: true };
      });
      const headers = new Headers({ "Cache-Control": "no-store" });
      if (result.clearCookie) headers.set("Set-Cookie", portalSessionCookie(request, "", true, origin));
      return Response.json(result.receipt, { headers });
    });
  };
}
