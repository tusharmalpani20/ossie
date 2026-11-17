import { readFileSync } from 'node:fs';

export type EmailPayload = { from: string; to: string; subject: string; html: string; text: string;
  attachments?: { filename: string; content: string; content_id: string; content_type: string }[] };
const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
export function renderAccountEmail(config: { from: string }, recipient: string, actionUrl: string, invitation?: string): EmailPayload {
  const title = invitation ? `You’re invited to ${invitation}` : 'Reset your Ossie password';
  const description = invitation ? `Join ${invitation} on Ossie. Sign up or sign in with this email address, then accept your invitation.`
    : 'We received a request to reset your Ossie password. Choose a new password using the link below.';
  const expiry = invitation ? 'This invitation expires after seven days and can be used once.' : 'This link expires after one hour and can be used once. If you did not request this, ignore this email.';
  const action = invitation ? 'View invitation' : 'Reset password';
  // Snapshot the inline image with the payload so retries and older queued emails stay unchanged.
  const mascot = readFileSync(new URL('../../../packages/brand/assets/png/ossie-app-icon-lilac-128.png', import.meta.url)).toString('base64');
  return { from: config.from, to: recipient, subject: title,
    attachments: [{ filename: 'ossie-octopus.png', content: mascot, content_id: 'ossie-octopus', content_type: 'image/png' }],
    text: `${title}\n\n${description}\n\n${actionUrl}\n\n${expiry}`,
    html: `<html><body style="margin:0;background:#f8f5ff;font-family:Arial,sans-serif;color:#241538"><main style="max-width:560px;margin:32px auto;padding:32px;background:white;border:2px solid #241538;border-radius:16px"><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="padding-right:12px"><img src="cid:ossie-octopus" width="64" height="64" alt="" style="display:block;border:0;border-radius:14px" /></td><td style="font-size:28px;font-weight:bold;color:#6b35c7;vertical-align:middle">Ossie</td></tr></table><h1 style="font-size:24px">${escape(title)}</h1><p>${escape(description)}</p><p style="margin:28px 0"><a href="${escape(actionUrl)}" style="display:inline-block;padding:14px 20px;background:#6b35c7;color:white;border-radius:8px;text-decoration:none;font-weight:bold">${action}</a></p><p>${escape(expiry)}</p><p style="font-size:12px;word-break:break-all">${escape(actionUrl)}</p></main></body></html>` };
}
