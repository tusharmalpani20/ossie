import type { ConnectionState, Organization, Project, CollectionPage } from "./extension-types";
import { instanceHostPermission, normalizeInstanceOrigin } from "./instance-origin";

type Handoff = { verifier: string; credential: string; challenge: string; credentialDigest: string; exchangeUnknown: boolean };
type StoredConnection = { version: 1; instance: ConnectionState["instance"]; user: ConnectionState["user"]; credential: string | null; sessionExpiresAt: string | null; organization: Organization | null; project: Project | null; handoff: Handoff | null; signoutUnknown: boolean };
const storageKey = "ossie.connection";
const credentialPattern = /^[A-Za-z0-9_-]{43}$/;
const empty = (): StoredConnection => ({ version: 1, instance: null, user: null, credential: null, sessionExpiresAt: null, organization: null, project: null, handoff: null, signoutUnknown: false });
class BrokerError extends Error {
  constructor(message: string, public status = 0, public fields: Record<string, string> = {}, public state?: ConnectionState, public httpResponse = false) { super(message); }
}
const ready = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
let serial: Promise<unknown> = ready;
let authorityOverlay: StoredConnection | null = null;
async function read(): Promise<StoredConnection> {
  if (authorityOverlay) return structuredClone(authorityOverlay);
  const raw = (await chrome.storage.local.get(storageKey))[storageKey];
  if (!raw) return empty();
  const value = raw as StoredConnection;
  if (value.version !== 1 || (value.instance && normalizeInstanceOrigin(value.instance.origin).origin !== value.instance.origin) || (value.credential && !credentialPattern.test(value.credential))) {
    throw new BrokerError("The saved connection needs repair. Remove this extension's connection data before reconnecting.");
  }
  return value as StoredConnection;
}
async function save(value: StoredConnection) {
  try { await chrome.storage.local.set({ [storageKey]: value }); authorityOverlay = null; }
  catch { throw new BrokerError("Device storage could not save the connection. Free space and check the original instance before trying again."); }
}
async function saveAuthority(value: StoredConnection) {
  // An authoritative removal must clear the display even when local persistence fails.
  try { await save(value); }
  catch (failure) { authorityOverlay = structuredClone(value); throw new BrokerError((failure as Error).message, 0, {}, safe(value)); }
}
function safe(value: StoredConnection): ConnectionState {
  return { instance: value.instance, user: value.user, sessionExpiresAt: value.sessionExpiresAt, organization: value.organization, project: value.project, pendingSignIn: !!value.handoff, exchangeUnknown: !!value.handoff?.exchangeUnknown, signoutUnknown: value.signoutUnknown };
}
function randomCredential() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64(bytes);
}
function base64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function hash(value: string) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function clearSession(value: StoredConnection) { value.user = null; value.credential = null; value.sessionExpiresAt = null; value.organization = null; value.project = null; value.signoutUnknown = false; }
async function api<T>(origin: string, path: string, credential?: string | null, body?: unknown, discovery = false): Promise<T> {
  if (!await chrome.permissions.contains({ origins: [instanceHostPermission(origin)] })) throw new BrokerError("Instance access is unavailable. Grant access to this exact instance again.", 403);
  let response: Response;
  try {
    response = await fetch(origin + path, { method: body === undefined ? "GET" : "POST", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(15000), headers: { ...(credential ? { Authorization: `Bearer ${credential}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new BrokerError("The instance could not confirm the result. Retry or check this same instance."); }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  if (reader) while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 262144) { await reader.cancel(); throw new BrokerError("The instance response was too large to confirm.", discovery ? 422 : 0); } chunks.push(part.value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let data: Record<string, unknown>;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new BrokerError("The instance response could not be confirmed.", discovery ? 422 : response.ok ? 0 : response.status, {}, undefined, true); }
  if (!response.ok) throw new BrokerError(typeof data.error === "string" ? data.error : "The instance rejected this request.", response.status, data.fields as Record<string, string> | undefined, undefined, true);
  return data as T;
}
type SessionReceipt = { session: { id: string; expiresAt: string }; user: NonNullable<ConnectionState["user"]> };
function acceptSession(value: StoredConnection, receipt: SessionReceipt, credential: string) {
  if (!receipt.user?.id || !receipt.user.name || !receipt.session?.expiresAt) throw new BrokerError("The sign-in result could not be confirmed.");
  value.user = receipt.user; value.credential = credential; value.sessionExpiresAt = receipt.session.expiresAt; value.handoff = null;
}
async function refresh(value: StoredConnection) {
  if (!value.instance) return safe(value);
  const candidate = value.credential || value.handoff?.credential;
  if (!candidate) return safe(value);
  let removedScope = false;
  try {
    const receipt = await api<SessionReceipt>(value.instance.origin, "/api/extension/session", candidate);
    if (value.signoutUnknown) { value.user = null; value.organization = null; value.project = null; await save(value); return safe(value); }
    acceptSession(value, receipt, candidate);
    if (value.organization) {
      try { value.organization = (await api<{ organization: Organization }>(value.instance.origin, `/api/extension/organizations/${encodeURIComponent(value.organization.id)}`, candidate)).organization; }
      catch (failure) { if (failure instanceof BrokerError && [403, 404].includes(failure.status)) { value.organization = null; value.project = null; removedScope = true; } else throw failure; }
    }
    if (value.project) {
      try { value.project = (await api<{ project: Project }>(value.instance.origin, `/api/extension/projects/${encodeURIComponent(value.project.id)}`, candidate)).project; }
      catch (failure) { if (failure instanceof BrokerError && [403, 404].includes(failure.status)) { value.project = null; removedScope = true; } else throw failure; }
    }
    if (removedScope) await saveAuthority(value); else await save(value); return safe(value);
  } catch (failure) {
    if (failure instanceof BrokerError && failure.status === 401) {
      if (value.credential || value.signoutUnknown) { clearSession(value); value.handoff = null; }
      else if (value.handoff) value.handoff.exchangeUnknown = false;
      await saveAuthority(value); return safe(value);
    }
    throw failure;
  }
}
function requireSignedIn(value: StoredConnection) {
  if (!value.instance || !value.credential || !value.user || value.signoutUnknown) throw new BrokerError("Sign in to this instance before choosing a destination.", 401);
  return { origin: value.instance.origin, credential: value.credential };
}
function query(args: Record<string, unknown>) {
  const page = Number(args.page || 1), pageSize = Number(args.pageSize || 25);
  if (!Number.isSafeInteger(page) || page < 1 || ![25, 50, 100].includes(pageSize)) throw new BrokerError("Choose a valid result page.");
  return new URLSearchParams({ q: String(args.q || ""), page: String(page), pageSize: String(pageSize) }).toString();
}
async function handle(args: Record<string, unknown>) {
  const value = await read();
  switch (args.action) {
    case "state": return safe(value);
    case "verify": {
      if (value.credential || value.handoff || value.signoutUnknown) throw new BrokerError("Resolve sign-in or sign out before connecting another instance.");
      const { origin } = normalizeInstanceOrigin(String(args.origin || ""));
      let discovery: { instance: { id: string; origin: string; name: string }; protocol: { major: number }; capabilities: { extensionSignIn: boolean; capture: boolean } };
      try { discovery = await api(origin, "/.well-known/ossie", null, undefined, true); }
      catch (failure) { if (failure instanceof BrokerError && failure.httpResponse && failure.status < 500) throw new BrokerError("This origin responded but did not identify itself as a compatible Ossie instance.", 422); throw failure; }
      if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(discovery?.instance?.id || "") || discovery.instance.origin !== origin || discovery.protocol?.major !== 1 || discovery.capabilities?.extensionSignIn !== true || typeof discovery.capabilities.capture !== "boolean") throw new BrokerError("This origin did not identify itself as a compatible Ossie instance.", 422);
      const label = String(args.label || discovery.instance.name || "Ossie").trim();
      if (!label || label.length > 120) throw new BrokerError("Use a label of 1–120 characters.");
      const next = empty(); next.instance = { id: discovery.instance.id, origin, label, protocolMajor: 1, capture: discovery.capabilities.capture }; await save(next); return safe(next);
    }
    case "startSignIn": {
      if (!value.instance || value.credential || value.signoutUnknown || value.handoff?.exchangeUnknown) throw new BrokerError("Resolve the current connection before starting sign-in.");
      if (!value.handoff) {
        const verifier = randomCredential(), credential = randomCredential();
        value.handoff = { verifier, credential, challenge: base64(await hash(verifier)), credentialDigest: Array.from(await hash(credential), byte => byte.toString(16).padStart(2, "0")).join(""), exchangeUnknown: false };
        await save(value);
      }
      const params = new URLSearchParams({ instanceId: value.instance.id, codeChallenge: value.handoff.challenge, credentialDigest: value.handoff.credentialDigest });
      await chrome.tabs.create({ url: `${value.instance.origin}/extension/connect?${params}` }); return safe(value);
    }
    case "cancelSignIn": {
      if (value.handoff?.exchangeUnknown) throw new BrokerError("Check the sign-in result before canceling.");
      value.handoff = null; await save(value); return safe(value);
    }
    case "exchange": {
      if (!value.instance || !value.handoff || value.credential || value.signoutUnknown) throw new BrokerError("Start sign-in for this instance first.");
      if (value.handoff.exchangeUnknown) throw new BrokerError("Check the original sign-in outcome before submitting again.");
      const code = String(args.code || "").trim(); if (!credentialPattern.test(code)) throw new BrokerError("Paste the complete one-time code from this instance.", 422, { code: "Paste the complete code." });
      value.handoff.exchangeUnknown = true; await save(value);
      try {
        const receipt = await api<SessionReceipt>(value.instance.origin, "/api/extension/session/exchange", null, { instanceId: value.instance.id, code, codeVerifier: value.handoff.verifier, credential: value.handoff.credential });
        acceptSession(value, receipt, value.handoff.credential); await save(value); return safe(value);
      } catch (failure) {
        if (value.handoff && failure instanceof BrokerError && [400, 401, 403, 404, 410, 422].includes(failure.status)) { value.handoff.exchangeUnknown = false; await save(value); }
        throw failure;
      }
    }
    case "refresh": return refresh(value);
    case "organizations": {
      const auth = requireSignedIn(value); return api<CollectionPage<Organization>>(auth.origin, `/api/extension/organizations?${query(args)}`, auth.credential);
    }
    case "projects": {
      const auth = requireSignedIn(value), id = String(args.organizationId || "");
      if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new BrokerError("Choose an Organization.");
      return api<CollectionPage<Project>>(auth.origin, `/api/extension/organizations/${id}/projects?${query(args)}`, auth.credential);
    }
    case "selectDestination": {
      const auth = requireSignedIn(value), id = String(args.organizationId || "");
      const organizations = await api<CollectionPage<Organization>>(auth.origin, `/api/extension/organizations?${query({ q: String(args.organizationName || ""), pageSize: 100 })}`, auth.credential);
      let organization = organizations.items.find(item => item.id === id);
      // Selection may come from a later page: use an exact scoped endpoint rather than assuming page one.
      if (!organization) organization = (await api<{ organization: Organization }>(auth.origin, `/api/extension/organizations/${encodeURIComponent(id)}`, auth.credential)).organization;
      let project: Project | null = null;
      if (args.projectId) { project = (await api<{ project: Project }>(auth.origin, `/api/extension/projects/${encodeURIComponent(String(args.projectId))}`, auth.credential)).project; if (project.organizationId !== organization.id) throw new BrokerError("This Project is unavailable.", 404); }
      value.organization = organization; value.project = project; await save(value); return safe(value);
    }
    case "label": {
      if (!value.instance) throw new BrokerError("Verify an instance first.");
      const label = String(args.label || "").trim(); if (!label || label.length > 120) throw new BrokerError("Use a label of 1–120 characters.", 422);
      value.instance.label = label; await save(value); return safe(value);
    }
    case "signout": {
      if (!value.instance) return safe(value);
      if (value.handoff?.exchangeUnknown) throw new BrokerError("Check sign-in before signing out or changing instances.");
      if (!value.credential) { clearSession(value); value.handoff = null; await save(value); return safe(value); }
      value.signoutUnknown = true; value.user = null; value.organization = null; value.project = null; await save(value);
      try { await api(value.instance.origin, "/api/extension/session/signout", value.credential, {}); }
      catch (failure) { if (!(failure instanceof BrokerError && failure.status === 401)) throw failure; }
      clearSession(value); value.handoff = null; await saveAuthority(value); return safe(value);
    }
    default: throw new BrokerError("This extension action is unavailable.");
  }
}
chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  const allowedUrl = chrome.runtime.getURL("popup.html");
  if (sender.id !== chrome.runtime.id || sender.url?.split("?")[0].split("#")[0] !== allowedUrl || !message || typeof message !== "object") {
    respond({ ok: false, error: "This action must come from the Ossie extension." }); return false;
  }
  const job = serial.then(async () => { await ready; return handle(message as Record<string, unknown>); });
  serial = job.catch(() => {});
  void job.then(data => respond({ ok: true, data }), failure => respond({ ok: false, error: failure instanceof Error ? failure.message : "The extension could not confirm this action.", ...(failure instanceof BrokerError ? { status: failure.status, fields: failure.fields, state: failure.state } : {}) }));
  return true;
});
