import { revokeMcpAccountCredentials } from "./mcp/account-revocation";
import type { SQL, TransactionSQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { lockAccountPassword } from './account-password';
import { ApiError, audit, jsonBody, value } from './core';
import { emailConfigured, queueResetEmail, type EmailConfiguration } from './email-delivery';

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const generic = 'If an account exists for this email, a password reset link will be sent.';
async function limit(db: SQL, identity: string, maximum: number) {
  const rows = await db`INSERT INTO recovery_rate_limits(bucket) VALUES (${digest(identity)})
    ON CONFLICT(bucket) DO UPDATE SET
      attempts=CASE WHEN recovery_rate_limits.window_start<=clock_timestamp()-interval '15 minutes' THEN 1 ELSE recovery_rate_limits.attempts+1 END,
      window_start=CASE WHEN recovery_rate_limits.window_start<=clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE recovery_rate_limits.window_start END
    RETURNING attempts`;
  // Prune old hashed buckets without retaining email addresses or client IPs.
  await db`DELETE FROM recovery_rate_limits WHERE window_start<clock_timestamp()-interval '1 day'`;
  if (rows[0].attempts > maximum) throw new ApiError(429, 'Too many attempts. Try again in 15 minutes.');
}
export async function revokePasswordRecovery(tx: TransactionSQL, userId: string) {
  await tx`UPDATE password_reset_tokens SET revoked_at=clock_timestamp() WHERE user_id=${userId} AND consumed_at IS NULL AND revoked_at IS NULL`;
  await tx`UPDATE email_messages e SET state='cancelled',encrypted_payload=NULL
    WHERE e.reset_token_id IN (SELECT id FROM password_reset_tokens WHERE user_id=${userId}) AND e.state IN ('pending','processing')`;
}
export async function passwordRecoveryRoutes(db: SQL, request: Request, config: EmailConfiguration, clientAddress?: string): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (path !== '/api/auth/forgot-password' && path !== '/api/auth/reset-password') return null;
  if (request.method !== 'POST') throw new ApiError(404, 'This endpoint is unavailable.');
  // Check origin/content type before counting an attempt; forged origins cannot spend the bucket.
  const body = await jsonBody(request, config.publicOrigin);
  await limit(db, `client:${clientAddress || 'unknown'}`, 30);
  const respond = (data: object) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  if (path.endsWith('/forgot-password')) {
    const email = value(body, 'email').trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(422, 'Check the highlighted fields.', { email: 'Enter a valid email address.' });
    await limit(db, `email:${email}`, 5);
    if (emailConfigured(config)) {
      const users = await db`SELECT id::text FROM users WHERE email=${email}`;
      if (users[0]) await db.begin(async tx => {
        const userId = users[0].id;
        await lockAccountPassword(tx, userId);
        const current = await tx`SELECT email FROM users WHERE id=${userId} FOR UPDATE`;
        if (current[0]?.email !== email) return;
        await revokePasswordRecovery(tx, userId);
        const token = randomBytes(32).toString('base64url');
        const [{ id }] = await tx`INSERT INTO password_reset_tokens(user_id,credential_digest) VALUES (${userId},${digest(token)}) RETURNING id::text`;
        await queueResetEmail(tx, { resetTokenId: id, recipient: email, credential: token }, config);
        await audit(tx, userId, null, id, 'user.password.reset.requested');
      });
    }
    return respond({ message: generic });
  }
  const token = value(body, 'token');
  await limit(db, `token:${token.slice(0,200)}`, 5);
  const password = value(body, 'password');
  const fields: Record<string,string> = {};
  if (password.length < 8 || password.length > 128) fields.password = 'Use a password of 8–128 characters.';
  if (password !== value(body, 'confirmation')) fields.confirmation = 'The passwords do not match.';
  if (Object.keys(fields).length) throw new ApiError(422, 'Check the highlighted fields.', fields);
  const unavailable = () => new ApiError(400, 'This reset link is invalid or expired. Request a new password reset.');
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) throw unavailable();
  const rows = await db`SELECT user_id::text FROM password_reset_tokens WHERE credential_digest=${digest(token)} AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp()`;
  if (!rows[0]) throw unavailable();
  const passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id' });
  await db.begin(async tx => {
    const userId = rows[0].user_id;
    // Follow signed-in password changes: account advisory lock, sessions, user, token.
    await lockAccountPassword(tx, userId);
    const sessions = await tx`SELECT id FROM sessions WHERE user_id=${userId} ORDER BY id FOR UPDATE`;
    const users = await tx`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    if (!users[0]) throw unavailable();
    const consumed = await tx`UPDATE password_reset_tokens SET consumed_at=clock_timestamp()
      WHERE credential_digest=${digest(token)} AND user_id=${userId} AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id::text`;
    if (!consumed[0]) throw unavailable();
    await tx`UPDATE users SET password_hash=${passwordHash} WHERE id=${userId}`;
    await tx`DELETE FROM sessions WHERE user_id=${userId}`;
    const grants = await tx`UPDATE extension_authorizations SET revoked_at=clock_timestamp() WHERE actor_id=${userId} AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id`;
    await revokePasswordRecovery(tx, userId);
    const mcpAuthorizationsRevoked = await revokeMcpAccountCredentials(tx, userId);
    await audit(tx, userId, null, consumed[0].id, 'user.password.reset', {
      sessionsRevoked: sessions.length, extensionApprovalsRevoked: grants.length,
      ...(mcpAuthorizationsRevoked ? { mcpAuthorizationsRevoked } : {}),
    });
  });
  return respond({ ok: true });
}
