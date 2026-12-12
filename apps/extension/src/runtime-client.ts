import type { ConnectionState } from "./extension-types";
import { instanceHostPermission, normalizeInstanceOrigin } from "./instance-origin";
import { forgetVerification, rememberVerification, pendingVerification, type VerificationReturn } from "./verification-return";
export class ConnectionError extends Error {
  constructor(message: string, public status = 0, public fields: Record<string, string> = {}, public state?: ConnectionState) { super(message); }
}
export async function request<T>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  const reply = await chrome.runtime.sendMessage({ action, ...args });
  if (!reply?.ok) throw new ConnectionError(reply?.error || "The extension could not confirm this action.", reply?.status, reply?.fields, reply?.state);
  return reply.data as T;
}
export async function verifyInstance(input: string, onAccessGranted: () => void,
  popup?: { previous: string | null; resume?: VerificationReturn }): Promise<ConnectionState> {
  const { origin } = normalizeInstanceOrigin(input);
  const permission = { origins: [instanceHostPermission(origin)] };
  const resume = popup?.resume;
  // Both calls must start in the click task. Even awaiting a storage write
  // before requesting the permission can cost us Chrome's user gesture.
  const stored = resume ?? (popup ? rememberVerification(origin, popup.previous) : undefined);
  try {
    const granted = resume ? await chrome.permissions.contains(permission) : await chrome.permissions.request(permission);
    if (!granted) throw new ConnectionError("Allow access to this instance to verify it. Your browsing tabs have not been requested.", 403);
    if (resume) {
      const current = await pendingVerification(await request<ConnectionState>("state"));
      if (current?.origin !== origin || resume.origin !== origin ||
          current.expiresAt !== resume.expiresAt || current.previous !== resume.previous)
        throw new ConnectionError("The connection changed. Verify this address again.");
    }
    onAccessGranted();
    const value = await request<ConnectionState>("verify", { origin });
    if (value.instance?.origin !== origin) throw new ConnectionError("The server address changed. Verify this address again.");
    return value;
  } finally {
    const record = await stored;
    if (record) await forgetVerification(record);
  }
}
export { normalizeInstanceOrigin };
export async function restoreInstanceAccess(input: string): Promise<ConnectionState> {
  const { origin } = normalizeInstanceOrigin(input);
  const granted = await chrome.permissions.request({ origins: [instanceHostPermission(origin)] });
  if (!granted) throw new ConnectionError("Instance access was not granted. Restore access to check the original connection.", 403);
  return request<ConnectionState>("refresh");
}
