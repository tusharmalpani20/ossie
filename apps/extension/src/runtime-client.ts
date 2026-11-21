import type { ConnectionState } from "./extension-types";
import { instanceHostPermission, normalizeInstanceOrigin } from "./instance-origin";
export class ConnectionError extends Error {
  constructor(message: string, public status = 0, public fields: Record<string, string> = {}, public state?: ConnectionState) { super(message); }
}
export async function request<T>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  const reply = await chrome.runtime.sendMessage({ action, ...args });
  if (!reply?.ok) throw new ConnectionError(reply?.error || "The extension could not confirm this action.", reply?.status, reply?.fields, reply?.state);
  return reply.data as T;
}
export async function verifyInstance(input: string, onAccessGranted: () => void): Promise<ConnectionState> {
  const { origin } = normalizeInstanceOrigin(input);
  // Request synchronously from the popup's click handler, before any network await.
  const granted = await chrome.permissions.request({ origins: [instanceHostPermission(origin)] });
  if (!granted) throw new ConnectionError("Allow access to this instance to verify it. Your browsing tabs have not been requested.", 403);
  onAccessGranted();
  return request<ConnectionState>("verify", { origin });
}
export { normalizeInstanceOrigin };
export async function restoreInstanceAccess(input: string): Promise<ConnectionState> {
  const { origin } = normalizeInstanceOrigin(input);
  const granted = await chrome.permissions.request({ origins: [instanceHostPermission(origin)] });
  if (!granted) throw new ConnectionError("Instance access was not granted. Restore access to check the original connection.", 403);
  return request<ConnectionState>("refresh");
}
