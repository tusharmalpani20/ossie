import { revokeMcpAccountCredentials } from "./mcp/account-revocation";
import { revokePasswordRecovery } from "./password-recovery";
import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, audit, jsonBody, value, type Session } from "./core";

export async function lockAccountPassword(tx: TransactionSQL, userId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`account-password:${userId}`},0))`;
}

export async function accountPasswordRoutes(db: SQL, request: Request, auth: Session | null, configuredOrigin?: string): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/account/password") return null;
  if (request.method !== "POST") throw new ApiError(404, "This endpoint is unavailable.");
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const body = await jsonBody(request, configuredOrigin);
  const currentPassword = value(body, "currentPassword");
  const newPassword = value(body, "newPassword");
  const fields: Record<string, string> = {};
  if (!currentPassword || currentPassword.length > 128) fields.currentPassword = "Enter your current password.";
  if (newPassword.length < 8 || newPassword.length > 128) fields.newPassword = "Use a password of 8–128 characters.";
  if (newPassword !== value(body, "confirmation")) fields.confirmation = "The passwords do not match.";
  if (currentPassword === newPassword) fields.newPassword = "Choose a different password.";
  if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);

  await db.begin(async tx => {
    // Serialize password changes BEFORE any session lock. Starting with only the
    // actor session would deadlock two actors each trying to revoke the other.
    await lockAccountPassword(tx, auth.user_id);
    const sessions = await tx`SELECT id::text,kind FROM sessions WHERE user_id=${auth.user_id} ORDER BY id FOR UPDATE`;
    if (!sessions.some((session: { id: string; kind: string }) => session.id === auth.id && session.kind === "portal")) throw new ApiError(401, "Sign in to continue.");
    await assertCurrentSession(tx, auth);
    // All session locks precede the user lock, matching ordinary account edits.
    // Sign-in rechecks this hash under the user lock before creating a session.
    const users = await tx`SELECT password_hash FROM users WHERE id=${auth.user_id} FOR UPDATE`;
    if (!users[0] || !await Bun.password.verify(currentPassword, users[0].password_hash)) {
      throw new ApiError(422, "Check the highlighted fields.", { currentPassword: "The current password is incorrect." });
    }
    const passwordHash = await Bun.password.hash(newPassword, { algorithm: "argon2id" });
    await assertCurrentSession(tx, auth);
    await tx`UPDATE users SET password_hash=${passwordHash} WHERE id=${auth.user_id}`;
    await revokePasswordRecovery(tx, auth.user_id);
    await tx`DELETE FROM sessions WHERE user_id=${auth.user_id} AND id<>${auth.id}`;
    const grants = await tx`UPDATE extension_authorizations SET revoked_at=clock_timestamp()
      WHERE actor_id=${auth.user_id} AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id`;
    const mcpAuthorizationsRevoked = await revokeMcpAccountCredentials(tx, auth.user_id);
    await audit(tx, auth.user_id, null, auth.user_id, "user.password.changed", {
      otherSessionsRevoked: sessions.length - 1, extensionApprovalsRevoked: grants.length,
      ...(mcpAuthorizationsRevoked ? { mcpAuthorizationsRevoked } : {}),
    });
    // Hashing and lock waits can outlast the session's expiry. Roll back all
    // password, revocation and audit changes if the actor is no longer current.
    await assertCurrentSession(tx, auth);
  });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
