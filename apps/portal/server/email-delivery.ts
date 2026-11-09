import type { SQL, TransactionSQL } from 'bun';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { ApiError } from './core';

export type EmailConfiguration = { apiKey?: string; from?: string; publicOrigin?: string; tokenKey?: string };
export function loadEmailConfiguration(env: Record<string, string | undefined>, publicOrigin?: string): EmailConfiguration {
  const tokenKey = env.EMAIL_TOKEN_KEY?.trim();
  if (tokenKey && !/^[a-f0-9]{64}$/i.test(tokenKey)) throw new Error('EMAIL_TOKEN_KEY must contain 64 hexadecimal characters.');
  return { apiKey: env.RESEND_API_KEY?.trim() || undefined, from: env.EMAIL_FROM?.trim() || undefined,
    publicOrigin: publicOrigin || env.PUBLIC_BASE_URL?.trim() || undefined, tokenKey };
}
export function emailConfigured(config?: EmailConfiguration): config is Required<EmailConfiguration> {
  return !!(config?.apiKey && config.from && config.publicOrigin && config.tokenKey);
}

type Payload = { from: string; to: string; subject: string; html: string; text: string };
export type EmailSender = (payload: Payload, idempotencyKey: string, apiKey: string) => Promise<string>;
const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
function payload(config: Required<EmailConfiguration>, recipient: string, actionUrl: string, invitation?: string): Payload {
  const title = invitation ? `You’re invited to ${invitation}` : 'Reset your Ossie password';
  const description = invitation ? `Join ${invitation} on Ossie. Sign up or sign in with this email address, then accept your invitation.`
    : 'We received a request to reset your Ossie password. Choose a new password using the link below.';
  const expiry = invitation ? 'This invitation expires after seven days and can be used once.' : 'This link expires after one hour and can be used once. If you did not request this, ignore this email.';
  const action = invitation ? 'View invitation' : 'Reset password';
  return { from: config.from, to: recipient, subject: title,
    text: `${title}\n\n${description}\n\n${actionUrl}\n\n${expiry}`,
    html: `<html><body style="margin:0;background:#f8f5ff;font-family:Arial,sans-serif;color:#241538"><main style="max-width:560px;margin:32px auto;padding:32px;background:white;border:2px solid #241538;border-radius:16px"><p style="font-size:28px;font-weight:bold;color:#6b35c7">Ossie</p><h1 style="font-size:24px">${escape(title)}</h1><p>${escape(description)}</p><p style="margin:28px 0"><a href="${escape(actionUrl)}" style="display:inline-block;padding:14px 20px;background:#6b35c7;color:white;border-radius:8px;text-decoration:none;font-weight:bold">${action}</a></p><p>${escape(expiry)}</p><p style="font-size:12px;word-break:break-all">${escape(actionUrl)}</p></main></body></html>` };
}
function encrypt(value: Payload, key: string, id: string) {
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
  cipher.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString('base64');
}
function decrypt(value: string, key: string, id: string): Payload {
  const bytes = Buffer.from(value, 'base64'), cipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(id)); cipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
}
async function queue(tx: TransactionSQL, config: EmailConfiguration | undefined, input: { recipient: string; credential: string; invitationId?: string; resetTokenId?: string; organizationName?: string }) {
  if (!emailConfigured(config)) throw new ApiError(503, 'Email delivery is not configured for this Ossie instance.');
  const [{ id }] = await tx`SELECT gen_ulid()::text AS id`;
  const action = input.invitationId ? `/invitations/${input.credential}` : `/reset-password#token=${input.credential}`;
  const encrypted = encrypt(payload(config, input.recipient, `${config.publicOrigin}${action}`, input.organizationName), config.tokenKey, id);
  await tx`INSERT INTO email_messages(id,purpose,invitation_id,reset_token_id,recipient,encrypted_payload)
    VALUES (${id},${input.invitationId ? 'invitation' : 'password_reset'},${input.invitationId ?? null},${input.resetTokenId ?? null},${input.recipient},${encrypted})`;
}
export async function queueInvitationEmail(tx: TransactionSQL, input: { invitationId: string; recipient: string; credential: string; organizationName: string }, config?: EmailConfiguration) {
  await queue(tx, config, input);
}
export async function queueResetEmail(tx: TransactionSQL, input: { resetTokenId: string; recipient: string; credential: string }, config: EmailConfiguration) {
  await queue(tx, config, input);
}
class PermanentEmailFailure extends Error {}
const resendSender: EmailSender = async (message, key, apiKey) => {
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', redirect: 'error',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(message), signal: AbortSignal.timeout(20_000) });
  // Never include provider response bodies in application errors or logs.
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && response.status !== 429) throw new PermanentEmailFailure('Email provider rejected the request.');
    throw new Error('Email provider request failed.');
  }
  const body = await response.json() as { id?: unknown };
  if (typeof body.id !== 'string' || body.id.length > 200) throw new Error('Email provider response was invalid.');
  return body.id;
};
export async function runEmailWorkerOnce(db: SQL, config: EmailConfiguration, sender: EmailSender = resendSender): Promise<boolean> {
  if (!emailConfigured(config)) return false;
  const lease = randomUUID();
  const row = await db.begin(async tx => {
    await tx`UPDATE email_messages e SET state='cancelled',encrypted_payload=NULL,lease_id=NULL,lease_until=NULL
      WHERE e.state IN ('pending','processing') AND (
        (e.first_attempt_at IS NOT NULL AND e.first_attempt_at<=clock_timestamp()-interval '23 hours') OR
        (e.purpose='invitation' AND NOT EXISTS(SELECT 1 FROM invitations i WHERE i.id=e.invitation_id AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>clock_timestamp())) OR
        (e.purpose='password_reset' AND NOT EXISTS(SELECT 1 FROM password_reset_tokens r WHERE r.id=e.reset_token_id AND r.revoked_at IS NULL AND r.consumed_at IS NULL AND r.expires_at>clock_timestamp())))`;
    const rows = await tx`SELECT id::text,encrypted_payload,attempts FROM email_messages WHERE
      ((state='pending' AND next_attempt_at<=clock_timestamp()) OR (state='processing' AND lease_until<=clock_timestamp()))
      ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
    const item = rows[0];
    if (!item) return null;
    if (item.attempts >= 5) {
      await tx`UPDATE email_messages SET state='failed',encrypted_payload=NULL,lease_id=NULL,lease_until=NULL WHERE id=${item.id}`;
      return null;
    }
    await tx`UPDATE email_messages SET state='processing',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,clock_timestamp()),lease_id=${lease},lease_until=clock_timestamp()+interval '60 seconds' WHERE id=${item.id}`;
    return item;
  });
  if (!row) return false;
  let providerId: string | null = null, terminal = false;
  try {
    let message: Payload;
    try { message = decrypt(row.encrypted_payload, config.tokenKey, row.id); }
    catch { throw new PermanentEmailFailure('Queued email could not be decrypted.'); }
    // Queue/lease acquisition can yield to revocation; recheck immediately before external delivery.
    const valid = await db`SELECT e.id FROM email_messages e WHERE e.id=${row.id} AND e.lease_id=${lease} AND e.state='processing' AND e.lease_until>clock_timestamp()
      AND ((e.purpose='invitation' AND EXISTS(SELECT 1 FROM invitations i WHERE i.id=e.invitation_id AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>clock_timestamp()))
      OR (e.purpose='password_reset' AND EXISTS(SELECT 1 FROM password_reset_tokens r WHERE r.id=e.reset_token_id AND r.revoked_at IS NULL AND r.consumed_at IS NULL AND r.expires_at>clock_timestamp())))`;
    if (!valid[0]) return true;
    providerId = await sender(message, `ossie/email/${row.id}`, config.apiKey);
  } catch (error) {
    terminal = error instanceof PermanentEmailFailure;
    // Durable attempts retain only sanitized state, never provider errors or token URLs.
  }
  const attempts = Number(row.attempts) + 1;
  await db`UPDATE email_messages SET state=${providerId ? 'accepted' : terminal || attempts >= 5 ? 'failed' : 'pending'},provider_id=${providerId},
    encrypted_payload=CASE WHEN ${!!providerId || terminal || attempts >= 5} THEN NULL ELSE encrypted_payload END,
    lease_id=NULL,lease_until=NULL,next_attempt_at=clock_timestamp()+(${Math.min(3600, 30 * 2 ** (attempts - 1))} * interval '1 second')
    WHERE id=${row.id} AND lease_id=${lease} AND state='processing'`;
  return true;
}
export function startEmailWorker(db: SQL, config: EmailConfiguration) {
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> = Promise.resolve();
  function schedule(delay: number) {
    if (!stopped) timer = setTimeout(() => { running = tick(); }, delay);
  }
  async function tick() {
    let more = false;
    try { more = await runEmailWorkerOnce(db, config); }
    catch { console.error('Email delivery worker could not complete its database operation.'); }
    schedule(more ? 0 : 1000);
  }
  if (emailConfigured(config)) schedule(0);
  return { async stop() { stopped = true; clearTimeout(timer); await running; } };
}
