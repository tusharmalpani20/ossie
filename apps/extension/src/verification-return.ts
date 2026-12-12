import type { ConnectionState } from "./extension-types";
import { normalizeInstanceOrigin } from "./instance-origin";

const key = "ossie.verificationReturn";
const lifetime = 120_000;

export type VerificationReturn = {
  origin: string;
  previous: string | null;
  expiresAt: number;
};

// Chrome can close its popup while the host permission prompt is still open.
// Store only normalized origins, never the URL path or any sign-in data.
export async function rememberVerification(origin: string, previous: string | null) {
  const record = { origin: normalizeInstanceOrigin(origin).origin, previous, expiresAt: Date.now() + lifetime };
  try {
    if (!chrome.storage?.session) return;
    await chrome.storage.session.set({ [key]: record });
    return record;
  } catch {
    // Optional recovery storage must not prevent an ordinary verification.
    return;
  }
}

export async function forgetVerification(record: VerificationReturn) {
  try {
    const saved = (await chrome.storage.session.get(key))[key] as VerificationReturn | undefined;
    if (saved?.expiresAt === record.expiresAt && saved.origin === record.origin && saved.previous === record.previous)
      await chrome.storage.session.remove(key);
  } catch { /* An expired record cannot be resumed. */ }
}

export async function pendingVerification(state: ConnectionState): Promise<VerificationReturn | null> {
  try {
    if (!chrome.storage?.session) return null;
    const record = (await chrome.storage.session.get(key))[key] as VerificationReturn | undefined;
    if (!record) return null;
    const remaining = record.expiresAt - Date.now();
    if (!Number.isSafeInteger(record.expiresAt) || remaining <= 0 || remaining > lifetime ||
        state.user || state.pendingSignIn || state.signoutUnknown || state.exchangeUnknown ||
        record.previous !== (state.instance?.origin ?? null) || record.origin === state.instance?.origin ||
        typeof record.origin !== "string" || normalizeInstanceOrigin(record.origin).origin !== record.origin) {
      await forgetVerification(record);
      return null;
    }
    return record;
  } catch {
    return null;
  }
}
