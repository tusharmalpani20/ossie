import { isProjectRole } from "@ossie/shared";
import { clearReviewEdits } from "./review-session";
import { CaptureAdmission } from './capture-admission';
import { captureStartBinding, matchesCaptureStartBinding } from './capture-start-binding';
import { createToolbarIconSync } from './toolbar-icon';
import { StepScreenshotCaptureStorage } from './step-screenshot-capture-storage';
import { StepScreenshotCapturePreparation } from './step-screenshot-capture-preparation';
import { StepScreenshotCaptureController, StepScreenshotCaptureControllerError } from './step-screenshot-capture-controller';
import { StepScreenshotCaptureTransport } from './step-screenshot-capture-transport';
import { stepScreenshotCaptureCommand, type StepScreenshotCaptureCommand } from './step-screenshot-capture-protocol';
import { readStepScreenshotCapturePage } from './step-screenshot-capture-page';
import { takeStepScreenshot } from './step-screenshot-page';
import { captureRetakeCommand, type CaptureRetakeCommand } from "./capture-retake-protocol";
import { CaptureEditorBroker, CaptureEditorBrokerError, captureEditorCommand, type CaptureEditorAuthority } from "./capture-editor-broker";
import { CaptureEditorPreparation } from "./capture-editor-preparation";
import { readCaptureEditorPage } from "./capture-editor-page";
import { validateCaptureRetakeReview } from "./capture-retake";
import { CaptureController } from "./capture-controller";
import { CaptureStorage, CaptureStorageError, CAPTURE_STORAGE_KEY, validateCaptureRecord, sameCaptureScope } from "./capture-storage";
import { CapturePageError } from "./capture-page";
import { CaptureTransport, CaptureError, captureId, operationId } from "./capture-transport";
import type { CaptureRecord, CaptureScope } from "./capture-types";
import type { ConnectionState, Organization, Project, CollectionPage } from "./extension-types";
import { instanceHostPermission, normalizeInstanceOrigin } from "./instance-origin";
import { validateCaptureDestination, validateCaptureDestinationCollection, validateCaptureDestinationReview, validateCaptureFinishDestinationReview,
  validateCaptureTarget, validateCaptureParentPage, validateCaptureEntryPage, validateRecentContents, parseStepScreenshotCaptureReturn,
  type CaptureTarget, type CaptureDestination, type CaptureDestinationCollectionQuery } from "@ossie/shared";

import { injectPortalApprovalWatcher, matchesApprovalTab, parsePortalCompletion, type ApprovalTabBinding } from "./portal-signin-bridge";

type Handoff = { verifier: string; credential: string; challenge: string; credentialDigest: string; exchangeUnknown: boolean };
type StoredConnection = { version: 1; instance: ConnectionState["instance"]; user: ConnectionState["user"]; credential: string | null; sessionExpiresAt: string | null; organization: Organization | null; project: Project | null; handoff: Handoff | null; signoutUnknown: boolean };
const storageKey = "ossie.connection";
const approvalTabKey = "ossie.portalSignInTab";
const credentialPattern = /^[A-Za-z0-9_-]{43}$/;
const empty = (): StoredConnection => ({ version: 1, instance: null, user: null, credential: null, sessionExpiresAt: null, organization: null, project: null, handoff: null, signoutUnknown: false });
class BrokerError extends Error {
  constructor(message: string, public status = 0, public fields: Record<string, string> = {}, public state?: ConnectionState, public httpResponse = false) { super(message); }
}
const ready = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
let serial: Promise<unknown> = ready;
let authorityOverlay: StoredConnection | null = null;
let screenshotAuthorityTransitions = 0;
const syncToolbarIcon = createToolbarIconSync(details => chrome.action.setIcon(details));
function updateToolbarIcon(value: StoredConnection) {
  if (typeof chrome.action?.setIcon !== 'function') return;
  void syncToolbarIcon(value.credential && value.user && !value.signoutUnknown
    ? value.organization?.internalTheme : undefined);
}
async function read(): Promise<StoredConnection> {
  if (authorityOverlay) return structuredClone(authorityOverlay);
  return storedConnection((await chrome.storage.local.get(storageKey))[storageKey]);
}
function storedConnection(raw: unknown): StoredConnection {
  if (!raw) return empty();
  const value = raw as StoredConnection;
  if (value.version !== 1 || (value.instance && normalizeInstanceOrigin(value.instance.origin).origin !== value.instance.origin) || (value.credential && !credentialPattern.test(value.credential))) {
    throw new BrokerError("The saved connection needs repair. Remove this extension's connection data before reconnecting.");
  }
  return value as StoredConnection;
}
async function save(value: StoredConnection) {
  screenshotAuthorityTransitions++;
  stepScreenshotCapture.retire();
  try {
  if (preparationIdentity(await read()) !== preparationIdentity(value)) {
    stepScreenshotCapture.retire();
    // Losing authority must remain possible even on hosts with unavailable or
    // damaged temporary storage. The private controller fence retires immediately.
    if (chrome.storage.session) void stepScreenshotPreparation.retireReady().catch(() => {});
    await editorBroker.clear();
  }
  try { await chrome.storage.local.set({ [storageKey]: value }); authorityOverlay = null; updateToolbarIcon(value); }
  catch { throw new BrokerError("Device storage could not save the connection. Free space and check the original instance before trying again."); }
  } finally { screenshotAuthorityTransitions--; }
}
async function saveAuthority(value: StoredConnection) {
  // An authoritative removal must clear the display even when local persistence fails.
  try { await save(value); }
  catch (failure) { authorityOverlay = structuredClone(value); updateToolbarIcon(value); throw new BrokerError((failure as Error).message, 0, {}, safe(value)); }
}
function safe(value: StoredConnection): ConnectionState {
  return { instance: value.instance, user: value.user, sessionExpiresAt: value.sessionExpiresAt, organization: value.organization, project: value.project, pendingSignIn: !!value.handoff, exchangeUnknown: !!value.handoff?.exchangeUnknown, signoutUnknown: value.signoutUnknown };
}
async function approvalTab(): Promise<ApprovalTabBinding | null> {
  if (!chrome.storage.session) return null;
  const raw = (await chrome.storage.session.get(approvalTabKey))[approvalTabKey] as ApprovalTabBinding | undefined;
  return raw && Number.isSafeInteger(raw.tabId) && raw.tabId >= 0 && typeof raw.origin === "string" &&
    typeof raw.instanceId === "string" && typeof raw.codeChallenge === "string" && typeof raw.credentialDigest === "string" ? raw : null;
}
async function clearApprovalTab() {
  // A stale binding cannot activate without the matching current pending handoff.
  if (chrome.storage.session) await chrome.storage.session.remove(approvalTabKey).catch(() => {});
}
/** Navigation is best effort after activation; a failure must not undo sign-in. */
async function finishApprovalTab(binding: ApprovalTabBinding | null) {
  await clearApprovalTab();
  if (!binding || !Number.isSafeInteger(binding.returnTabId) || binding.returnTabId! < 0 || binding.returnTabId === binding.tabId) return;
  try {
    // Only close the dedicated approval document, never a tab the user reused.
    const approval = await chrome.tabs.get(binding.tabId);
    if (!approval.url || !matchesApprovalTab(binding, binding.tabId, approval.url)) return;
    const original = await chrome.tabs.get(binding.returnTabId!);
    if (original.id !== binding.returnTabId || !Number.isSafeInteger(original.windowId)) return;
    await chrome.tabs.update(original.id, { active: true });
    await chrome.windows.update(original.windowId, { focused: true });
    const checked = await chrome.tabs.get(binding.tabId);
    if (checked.url && matchesApprovalTab(binding, binding.tabId, checked.url)) await chrome.tabs.remove(binding.tabId);
  } catch { /* Keep the portal confirmation as a fallback if return/close is unavailable. */ }
}
function currentApproval(value: StoredConnection, binding: ApprovalTabBinding) {
  return !value.credential && !value.user && !value.signoutUnknown && value.instance?.origin === binding.origin &&
    value.instance.id === binding.instanceId && value.handoff?.challenge === binding.codeChallenge &&
    value.handoff.credentialDigest === binding.credentialDigest;
}
async function watchApprovalTab(tabId: number, url: string) {
  const binding = await approvalTab();
  if (binding && matchesApprovalTab(binding, tabId, url) && currentApproval(await read(), binding)) {
    await injectPortalApprovalWatcher(binding);
  }
}
function randomCredential() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64(bytes);
}
function base64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function hash(value: string) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function clearSession(value: StoredConnection) { void clearReviewEdits().catch(() => {}); value.user = null; value.credential = null; value.sessionExpiresAt = null; value.organization = null; value.project = null; value.signoutUnknown = false; }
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
  const pendingApproval = await approvalTab();
  const completedApproval = pendingApproval && currentApproval(value, pendingApproval) ? pendingApproval : null;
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
    if (removedScope) { void capture.interrupt("Project access changed. Capture paused; confirmed review data is unavailable.").catch(() => {}); await saveAuthority(value); } else await save(value);
    await finishApprovalTab(completedApproval); return safe(value);
  } catch (failure) {
    if (failure instanceof BrokerError && failure.status === 401) {
      if (value.credential || value.signoutUnknown) { void capture.interrupt("The extension session expired. Sign in as the original author to recover capture.").catch(() => {}); clearSession(value); value.handoff = null; }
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
async function extensionRecentContents(args: Record<string, unknown>) {
  if ((Object.getPrototypeOf(args) !== Object.prototype && Object.getPrototypeOf(args) !== null) ||
    Reflect.ownKeys(args).length !== 1 || !Object.hasOwn(args, "action")) {
    throw new BrokerError("Read recent work from the selected Project without changing its scope.", 422);
  }
  const value = await read(), auth = requireSignedIn(value);
  const validId = (id: unknown): id is string => typeof id === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id);
  const liveSession = (connection: StoredConnection) => !connection.handoff && !connection.signoutUnknown &&
    typeof connection.sessionExpiresAt === "string" && Number.isFinite(Date.parse(connection.sessionExpiresAt)) &&
    Date.parse(connection.sessionExpiresAt) > Date.now();
  if (!liveSession(value)) throw new BrokerError("Confirm sign-in before reading recent work.", 401);
  if (!value.organization || !value.project || !validId(value.organization.id) || !validId(value.project.id) ||
    value.project.organizationId !== value.organization.id) throw new BrokerError("Choose an authorized Project before reading recent work.", 403);
  let raw: unknown;
  try {
    raw = await api(auth.origin, `/api/extension/projects/${value.project.id}/recent-contents`, auth.credential);
  } catch (failure) {
    // This read discloses only validated labels; server diagnostics and capture state remain private.
    throw new BrokerError("Recent work could not be confirmed. Retry this selected Project.", failure instanceof BrokerError ? failure.status : 0);
  }
  const result = validateRecentContents(raw, value.project.id);
  if (!result) throw new BrokerError("Recent work could not be confirmed. Retry this selected Project.");
  const current = await read();
  if (current.instance?.origin !== auth.origin || current.instance.id !== value.instance!.id ||
    current.user?.id !== value.user!.id || current.credential !== auth.credential || !liveSession(current) ||
    current.organization?.id !== value.organization.id || current.project?.id !== value.project.id ||
    current.project.organizationId !== value.organization.id) throw new BrokerError("The selected Project scope changed. Refresh recent work.", 403);
  return result;
}
async function captureDestinations(args: Record<string, unknown>) {
  const allowed = ["action", "kind", "q", "page", "pageSize"];
  if (Object.keys(args).some(key => !allowed.includes(key)) ||
    (args.kind !== "document" && args.kind !== "demo") ||
    (args.q !== undefined && (typeof args.q !== "string" || args.q.length > 2000 || args.q.includes("\0"))) ||
    (args.page !== undefined && (typeof args.page !== "number" || !Number.isSafeInteger(args.page) || args.page < 1 || args.page > 1000000)) ||
    (args.pageSize !== undefined && (typeof args.pageSize !== "number" || ![25, 50, 100].includes(args.pageSize)))) {
    throw new BrokerError("Choose a valid capture destination query.", 422);
  }
  const value = await read(), auth = requireSignedIn(value);
  const validId = (id: unknown): id is string => typeof id === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id);
  if (!value.organization || !value.project || !validId(value.organization.id) || !validId(value.project.id) ||
    value.project.organizationId !== value.organization.id) throw new BrokerError("Choose an authorized Project before reviewing destinations.", 403);
  const requestQuery: CaptureDestinationCollectionQuery = {
    projectId: value.project.id, kind: args.kind as "document" | "demo",
    q: args.q === undefined ? "" : (args.q as string).trim(), page: args.page === undefined ? 1 : args.page as number,
    pageSize: args.pageSize === undefined ? 25 : args.pageSize as 25 | 50 | 100,
  };
  let raw: unknown;
  try {
    raw = await api(auth.origin, `/api/extension/projects/${value.project.id}/capture-destinations?${query(requestQuery)}&kind=${requestQuery.kind}`, auth.credential);
  } catch (failure) {
    // This read never forwards server diagnostics or mutates a paused capture's scope.
    throw new BrokerError("Capture destinations could not be confirmed. Retry this selected Project.", failure instanceof BrokerError ? failure.status : 0);
  }
  const page = validateCaptureDestinationCollection(raw, requestQuery);
  if (!page) throw new BrokerError("Capture destinations could not be confirmed. Retry this selected Project.");
  const current = await read();
  if (current.instance?.origin !== auth.origin || current.instance.id !== value.instance!.id ||
    current.credential !== auth.credential || current.user?.id !== value.user!.id || current.signoutUnknown ||
    current.organization?.id !== value.organization.id || current.project?.id !== value.project.id ||
    current.project.organizationId !== value.organization.id) throw new BrokerError("The selected capture destination scope changed. Review it again.", 403);
  return page;
}
async function captureDestinationReview(args: Record<string, unknown>) {
  const keys = Reflect.ownKeys(args);
  if ((Object.getPrototypeOf(args) !== Object.prototype && Object.getPrototypeOf(args) !== null) ||
    keys.length !== 2 || !keys.every(key => key === "action" || key === "destination")) {
    throw new BrokerError("Choose a valid existing capture destination.", 422);
  }
  let destination: CaptureDestination;
  try { destination = validateCaptureDestination(args.destination); }
  catch { throw new BrokerError("Choose a valid existing capture destination.", 422); }
  if (destination.type !== "existing") throw new BrokerError("Choose an existing capture destination.", 422);
  // The validator owns the proposal before any await; caller mutation cannot retarget this read.
  const value = await read(), auth = requireSignedIn(value);
  const validId = (id: unknown): id is string => typeof id === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id);
  if (!value.organization || !value.project || !validId(value.organization.id) || !validId(value.project.id) ||
    value.project.organizationId !== value.organization.id) throw new BrokerError("Choose an authorized Project before reviewing destinations.", 403);
  const placement = destination.placement;
  const params = new URLSearchParams({
    kind: destination.kind, generation: String(destination.expectedGeneration), revision: String(destination.expectedRevision),
    parentId: "sectionId" in placement ? placement.sectionId : placement.chapterId,
    previousId: ("previousBlockId" in placement ? placement.previousBlockId : placement.previousScreenId) ?? "",
    nextId: ("nextBlockId" in placement ? placement.nextBlockId : placement.nextScreenId) ?? "",
  });
  let raw: unknown;
  try {
    raw = await api(auth.origin, `/api/extension/projects/${value.project.id}/capture-destinations/${destination.contentId}/review?${params}`, auth.credential);
  } catch (failure) {
    // Never forward native/server diagnostics or change connection/capture state during a review read.
    throw new BrokerError("The capture destination could not be confirmed. Check this selected Project again.", failure instanceof BrokerError ? failure.status : 0);
  }
  const review = validateCaptureDestinationReview(raw, { projectId: value.project.id, destination });
  if (!review) throw new BrokerError("The capture destination could not be confirmed. Check this selected Project again.");
  const current = await read();
  if (current.instance?.origin !== auth.origin || current.instance.id !== value.instance!.id ||
    current.credential !== auth.credential || current.user?.id !== value.user!.id || current.signoutUnknown ||
    current.organization?.id !== value.organization.id || current.project?.id !== value.project.id ||
    current.project.organizationId !== value.organization.id) throw new BrokerError("The selected capture destination scope changed. Review it again.", 403);
  return review;
}
async function captureFinishDestinationReview(args: Record<string, unknown>) {
  if ((Object.getPrototypeOf(args) !== Object.prototype && Object.getPrototypeOf(args) !== null) ||
    Reflect.ownKeys(args).length !== 1 || !Object.hasOwn(args, "action")) {
    throw new BrokerError("Check the original capture destination without changing its scope.", 422);
  }
  const record = await captureStorage.read();
  const receipt = record?.serverReceipt, destination = record?.scope.destination;
  if (!record || !receipt || destination?.type !== "existing" || record.pendingAction || record.finish || record.saved ||
    !["paused", "interrupted", "reviewing"].includes(record.localState) || !["active", "paused"].includes(receipt.state) ||
    receipt.confirmedCount < 1 || receipt.confirmedCount > 200 || Date.parse(receipt.recoveryDeadline) <= Date.now()) {
    throw new BrokerError("Recover and review the original confirmed capture before checking its destination.", 409);
  }
  const value = await read(), auth = requireSignedIn(value);
  if (value.instance!.id !== record.scope.instanceId || auth.origin !== record.scope.origin || value.user!.id !== record.scope.actorId) {
    throw new BrokerError("Sign in as the original capture author at the original instance.", 401);
  }
  let raw: unknown;
  try {
    // Current selected Project never replaces the original capture's server-owned scope.
    raw = await api(auth.origin, `/api/extension/capture-sessions/${receipt.id}/destination-review`, auth.credential);
  } catch (failure) {
    throw new BrokerError("The original capture destination could not be confirmed. Check this capture again.", failure instanceof BrokerError ? failure.status : 0);
  }
  const result = validateCaptureFinishDestinationReview(raw, {
    captureSessionId: receipt.id, projectId: record.scope.projectId, destination,
  });
  if (!result) throw new BrokerError("The original capture destination could not be confirmed. Check this capture again.");
  // A fresh authoring version is reviewable; a changed action receipt needs capture recovery first.
  if (result.captureRevision !== receipt.revision || result.confirmedCount !== receipt.confirmedCount) {
    throw new BrokerError("The confirmed capture changed. Check its original recovery item before reviewing the destination.", 409);
  }
  // One trusted device read fences both facts together. Separate awaited reads
  // could disclose private labels after signout during the final capture read.
  const snapshot = await chrome.storage.local.get([storageKey, CAPTURE_STORAGE_KEY]);
  const current = authorityOverlay ? structuredClone(authorityOverlay) : storedConnection(snapshot[storageKey]);
  const currentRecord = snapshot[CAPTURE_STORAGE_KEY] === undefined ? null : validateCaptureRecord(snapshot[CAPTURE_STORAGE_KEY]);
  if (current.instance?.origin !== auth.origin || current.instance.id !== record.scope.instanceId ||
    current.credential !== auth.credential || current.user?.id !== record.scope.actorId || current.signoutUnknown) {
    throw new BrokerError("The original capture connection changed. Check it again.", 403);
  }
  if (JSON.stringify(currentRecord) !== JSON.stringify(record) || Date.parse(receipt.recoveryDeadline) <= Date.now()) {
    throw new BrokerError("The original capture changed. Check its recovery item again.", 409);
  }
  return result;
}
async function captureChoices(args: Record<string, unknown>, operation: "parents" | "entries") {
  const required = operation === "parents" ? ["action", "target"] : ["action", "target", "parentId"];
  const keys = Reflect.ownKeys(args);
  if ((Object.getPrototypeOf(args) !== Object.prototype && Object.getPrototypeOf(args) !== null) ||
    !required.every(key => keys.includes(key)) || keys.some(key => typeof key !== "string" || ![...required, "page"].includes(key)) ||
    (args.page !== undefined && (typeof args.page !== "number" || !Number.isSafeInteger(args.page) || args.page < 1 || args.page > 1000000))) {
    throw new BrokerError("Choose a valid capture destination page.", 422);
  }
  let target: CaptureTarget;
  try { target = validateCaptureTarget(args.target); }
  catch { throw new BrokerError("Choose a valid capture destination target.", 422); }
  const validId = (id: unknown): id is string => typeof id === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id);
  const parentId = operation === "entries" ? args.parentId : null;
  if (operation === "entries" && !validId(parentId)) throw new BrokerError("Choose a valid destination Section or Chapter.", 422);
  const pageNumber = args.page === undefined ? 1 : args.page as number;
  // Own the target and primitive query before awaiting protected storage or HTTP.
  const value = await read(), auth = requireSignedIn(value);
  if (!value.organization || !value.project || !validId(value.organization.id) || !validId(value.project.id) ||
    value.project.organizationId !== value.organization.id) throw new BrokerError("Choose an authorized Project before reviewing destinations.", 403);
  const params = new URLSearchParams({ kind: target.kind, generation: String(target.expectedGeneration),
    revision: String(target.expectedRevision), page: String(pageNumber) });
  if (parentId !== null) params.set("parentId", parentId as string);
  let raw: unknown;
  try {
    raw = await api(auth.origin, `/api/extension/projects/${value.project.id}/capture-destinations/${target.contentId}/${operation}?${params}`, auth.credential);
  } catch (failure) {
    throw new BrokerError("Capture destination choices could not be confirmed. Check this selected Project again.", failure instanceof BrokerError ? failure.status : 0);
  }
  const scope = { projectId: value.project.id, target, page: pageNumber };
  const result = operation === "parents" ? validateCaptureParentPage(raw, scope)
    : validateCaptureEntryPage(raw, { ...scope, parentId: parentId as string });
  if (!result) throw new BrokerError("Capture destination choices could not be confirmed. Check this selected Project again.");
  const current = await read();
  if (current.instance?.origin !== auth.origin || current.instance.id !== value.instance!.id ||
    current.credential !== auth.credential || current.user?.id !== value.user!.id || current.signoutUnknown ||
    current.organization?.id !== value.organization.id || current.project?.id !== value.project.id ||
    current.project.organizationId !== value.organization.id) throw new BrokerError("The selected capture destination scope changed. Review it again.", 403);
  return result;
}
const captureStorage = new CaptureStorage(chrome.storage.local);
const stepScreenshotStorage = new StepScreenshotCaptureStorage(chrome.storage.local);
const captureAdmission = new CaptureAdmission({ workflowRecord: () => captureStorage.read(),
  stepScreenshotRecord: () => stepScreenshotStorage.read() });
const capture = new CaptureController(captureStorage, new CaptureTransport(async (scope) => {
  const value = await read(), auth = requireSignedIn(value);
  if (value.instance!.id !== scope.instanceId || auth.origin !== scope.origin || value.user!.id !== scope.actorId) throw new CaptureError("Sign in as the original capture author at the original instance to recover this capture.", 401);
  return { scope, credential: auth.credential };
}), async (kind, reviewedScope): Promise<CaptureScope> => {
  const value = await read();
  const checkScope = () => {
    if (!matchesCaptureStartBinding(reviewedScope, captureStartBinding(safe(value))))
      throw new CaptureError("The capture destination changed. Check the Project before starting.", 409);
  };
  checkScope();
  await refresh(value); requireSignedIn(value); checkScope();
  if (!value.organization || !value.project) throw new CaptureError("Choose an authorized Project before recording.", 403);
  return { instanceId: value.instance!.id, origin: value.instance!.origin, instanceLabel: value.instance!.label,
    actorId: value.user!.id, organizationId: value.organization.id, organizationName: value.organization.name,
    projectId: value.project.id, projectName: value.project.name, kind };
});
function preparationIdentity(value: StoredConnection) {
  return JSON.stringify([value.instance?.id, value.instance?.origin, value.instance?.capture,
    value.user?.id, value.credential, value.sessionExpiresAt, value.organization?.id, value.organization?.role,
    value.project?.id, value.project?.organizationId, value.project?.role, !!value.handoff, value.signoutUnknown]);
}
let sessionAccess: Promise<void> | null = null;
async function trustedPreparationStorage() {
  if (!chrome.storage.session) throw new CaptureEditorBrokerError();
  sessionAccess ??= chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(failure => {
    // A failed trusted-access setup grants nothing; allow a later explicit Retry to check again.
    sessionAccess = null;
    throw failure;
  });
  await sessionAccess;
  return chrome.storage.session;
}
const editorPreparation = new CaptureEditorPreparation({
  async get(key) { return (await trustedPreparationStorage()).get(key); },
  async set(record) { await (await trustedPreparationStorage()).set(record); },
  async remove(key) {
    // Older hosts can keep legacy capture working, but cannot prepare a handoff.
    if (chrome.storage.session) await (await trustedPreparationStorage()).remove(key);
  },
});
async function editorAuthority(): Promise<CaptureEditorAuthority> {
  const value = await read(), auth = requireSignedIn(value);
  const ids = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  const expiresAt = Date.parse(value.sessionExpiresAt ?? '');
  if (value.handoff || value.signoutUnknown || !value.instance?.capture || value.instance.protocolMajor !== 1
    || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new CaptureEditorBrokerError(401);
  if (!value.organization || !value.project || value.project.organizationId !== value.organization.id
    || ![value.instance.id, value.user!.id, value.organization.id, value.project.id].every(id => ids.test(id))
    || !['admin', 'member'].includes(value.organization.role)
    || !isProjectRole(value.project.role)) throw new CaptureEditorBrokerError(403);
  return { scope: { instanceId: value.instance.id, origin: auth.origin, userId: value.user!.id,
    organizationId: value.organization.id, projectId: value.project.id }, credential: auth.credential, expiresAt };
}
const editorBroker = new CaptureEditorBroker({ preparation: editorPreparation, authority: editorAuthority,
  captureRecord: () => captureStorage.read(), readHint: readCaptureEditorPage,
  review: hint => captureDestinationReview({ action: 'captureDestinationReview', destination: hint.destination }),
});
const stepScreenshotPreparation = new StepScreenshotCapturePreparation({
  async get(key) { return chrome.storage.session ? (await trustedPreparationStorage()).get(key) : {}; },
  async set(record) { await (await trustedPreparationStorage()).set(record); },
  async remove(key) { if (chrome.storage.session) await (await trustedPreparationStorage()).remove(key); },
});
async function stepScreenshotAuthority() {
  if (screenshotAuthorityTransitions) throw new BrokerError('Wait for the account or Project change to finish.', 409);
  const value = await editorAuthority();
  if (screenshotAuthorityTransitions) throw new BrokerError('Wait for the account or Project change to finish.', 409);
  return { ...value, scope: { instanceId: value.scope.instanceId, origin: value.scope.origin,
    actorId: value.scope.userId, organizationId: value.scope.organizationId, projectId: value.scope.projectId } };
}
const stepScreenshotCapture = new StepScreenshotCaptureController({
  storage: stepScreenshotStorage, preparation: stepScreenshotPreparation, admission: captureAdmission,
  authority: stepScreenshotAuthority,
  transport: new StepScreenshotCaptureTransport(async scope => {
    const current = await stepScreenshotAuthority();
    if (JSON.stringify(current.scope) !== JSON.stringify(scope)) throw new BrokerError('Restore the original screenshot account and Project.', 403);
    return current;
  }),
  readHint: scope => readStepScreenshotCapturePage({ origin: scope.origin, projectId: scope.projectId,
    actorUserId: scope.actorId, organizationId: scope.organizationId }),
  take: takeStepScreenshot,
});
async function stepScreenshotAction(command: StepScreenshotCaptureCommand) {
  try {
    switch (command.action) {
      case 'captureStepScreenshotState': return await stepScreenshotCapture.state();
      case 'captureStepScreenshotPrepare': return await stepScreenshotCapture.prepare();
      case 'captureStepScreenshotTake': return await stepScreenshotCapture.take(command.operationId);
      case 'captureStepScreenshotCheck': return await stepScreenshotCapture.check(command.operationId);
      case 'captureStepScreenshotRetry': return await stepScreenshotCapture.retry(command.operationId);
      case 'captureStepScreenshotClear': return await stepScreenshotCapture.clear(command.operationId);
      case 'captureStepScreenshotDiscard': return await stepScreenshotCapture.discard(command.operationId);
      case 'captureStepScreenshotReturn': {
        // Recheck the original receipt before opening a fixed, identifier-only Portal route.
        return await stepScreenshotCapture.returnToPortal(command.operationId, async operation => {
        const url = `${operation.origin}/projects/${operation.projectId}?view=documents&contentId=${operation.target.contentId}&stepId=${operation.target.stepId}&captureOperationId=${operation.operationId}`;
        if (!parseStepScreenshotCaptureReturn(url, { origin: operation.origin, projectId: operation.projectId,
          contentId: operation.target.contentId, stepId: operation.target.stepId })) throw new BrokerError('The original return route is unavailable.');
        await chrome.tabs.create({ url });
        });
      }
    }
  } catch (failure) {
    throw new BrokerError('The original screenshot command could not be confirmed. Check its outcome before continuing.',
      failure instanceof StepScreenshotCaptureControllerError || failure instanceof BrokerError ? failure.status : 0);
  }
}
async function refreshCaptureShortcut() {
  // Chrome shortcut settings can change without restarting the worker. Failure
  // clears the hint rather than advertising a key that may no longer work.
  try {
    const commands = await chrome.commands?.getAll?.();
    capture.setShortcut(commands?.find(item => item.name === "pause-capture")?.shortcut || null);
  } catch { capture.setShortcut(null); }
}
type RedactionCommand = { action: "captureCheckRedaction"; captureSessionId: string }
  | { action: "capturePreview"; captureSessionId: string; actionId: string; redactionOperationId: string };
function redactionCommand(args: Record<string, unknown>): RedactionCommand {
  const fields = args.action === "captureCheckRedaction" ? ["action", "captureSessionId"] : ["action", "captureSessionId", "actionId", "redactionOperationId"];
  const prototype = Object.getPrototypeOf(args), descriptors = Object.getOwnPropertyDescriptors(args);
  if ((prototype !== Object.prototype && prototype !== null) || Reflect.ownKeys(args).length !== fields.length
    || fields.some(key => !descriptors[key]?.enumerable || !("value" in descriptors[key]!)) || !captureId(args.captureSessionId))
    throw new BrokerError("Open the original capture to check the redacted copy.", 422);
  if (args.action === "captureCheckRedaction") return { action: args.action, captureSessionId: args.captureSessionId };
  if (!captureId(args.actionId) || !operationId(args.redactionOperationId)) throw new BrokerError("Choose the original redaction preview.", 422);
  return { action: "capturePreview", captureSessionId: args.captureSessionId, actionId: args.actionId, redactionOperationId: args.redactionOperationId.toLowerCase() };
}
async function redactionSnapshot() {
  // Read authority and its protected recovery item together, including after the controller's own save.
  const values = await chrome.storage.local.get([storageKey, CAPTURE_STORAGE_KEY]);
  return { connection: authorityOverlay ? structuredClone(authorityOverlay) : storedConnection(values[storageKey]),
    record: values[CAPTURE_STORAGE_KEY] === undefined ? null : validateCaptureRecord(values[CAPTURE_STORAGE_KEY]) };
}
function redactionAuthority(connection: StoredConnection, record: CaptureRecord) {
  const auth = requireSignedIn(connection);
  if (connection.handoff || !connection.sessionExpiresAt || !(Date.parse(connection.sessionExpiresAt) > Date.now())
    || connection.instance!.id !== record.scope.instanceId || auth.origin !== record.scope.origin || connection.user!.id !== record.scope.actorId)
    throw new BrokerError("Sign in as the original capture author at its original instance.", 401);
  return auth.credential;
}
async function redactionAction(command: RedactionCommand) {
  try {
    const original = await redactionSnapshot(), record = original.record;
    if (!record?.serverReceipt || record.serverReceipt.id !== command.captureSessionId) throw new BrokerError("This original capture is unavailable.", 409);
    const credential = redactionAuthority(original.connection, record);
    if (command.action === "capturePreview") {
      if (!(Date.parse(record.serverReceipt.recoveryDeadline) > Date.now()) || !["active", "paused"].includes(record.serverReceipt.state)
        || record.localState === "recording" || record.pendingAction || record.finish || record.saved || record.redaction?.pending)
        throw new BrokerError("Resolve the original capture before reviewing redaction.", 409);
      if (!record.redaction?.results.some(item => item.operationId === command.redactionOperationId
        && item.captureSessionId === command.captureSessionId && item.actionId === command.actionId))
        throw new BrokerError("This confirmed redaction preview is unavailable.", 404);
    }
    const result = command.action === "captureCheckRedaction" ? await capture.checkRedaction(command.captureSessionId)
      : await capture.preview(command.actionId, command.redactionOperationId);
    const current = await redactionSnapshot(), latest = current.record;
    if (!latest || redactionAuthority(current.connection, latest) !== credential || latest.createOperationId !== record.createOperationId
      || latest.serverReceipt?.id !== command.captureSessionId || !sameCaptureScope(record.scope, latest.scope))
      throw new BrokerError("The original capture changed before this result was confirmed.");
    if (command.action === "capturePreview") {
      if (JSON.stringify(latest) !== JSON.stringify(record)) throw new BrokerError("The original capture changed during preview.");
    } else {
      const state = result as import("./capture-ui-types").CaptureState;
      if (!state || JSON.stringify(state.scope) !== JSON.stringify(latest.scope) || JSON.stringify(state.session) !== JSON.stringify(latest.serverReceipt)
        || JSON.stringify(state.redaction) !== JSON.stringify(latest.redaction) || state.pending !== !!latest.pendingAction
        || state.finishUnknown !== !!latest.finish || JSON.stringify(state.saved) !== JSON.stringify(latest.saved) || state.error !== latest.error
        || state.status !== (latest.finish ? "finalizing" : !latest.serverReceipt ? "starting" : latest.localState === "recording" ? "paused" : latest.localState))
        throw new BrokerError("The original capture changed before this result was confirmed.");
    }
    return result;
  } catch (failure) {
    // Private network/storage diagnostics never cross the worker boundary.
    throw new BrokerError("Ossie couldn’t check whether the redacted copy was saved.",
      failure instanceof BrokerError || failure instanceof CaptureError ? failure.status : 0);
  }
}
async function retakeAction(command: CaptureRetakeCommand) {
  let retireRecording: (() => void) | undefined;
  try {
    const original = await redactionSnapshot(), record = original.record;
    if (!record?.serverReceipt || record.serverReceipt.id !== command.captureSessionId)
      throw new BrokerError("This original capture is unavailable.", 409);
    const credential = redactionAuthority(original.connection, record);
    if (!(Date.parse(record.serverReceipt.recoveryDeadline) > Date.now()) || !['active', 'paused'].includes(record.serverReceipt.state)
      || record.finish || record.saved || record.redaction?.pending)
      throw new BrokerError("Resolve the original capture before Retake.", 409);
    if (command.action === 'captureArmRetake') validateCaptureRetakeReview(command.review, record.scope.kind);
    if (command.action === 'captureChooseRetake' && command.replacement?.includeSourceLink !== undefined && record.scope.kind !== 'document')
      throw new BrokerError("Use the original capture review format.", 422);
    const result = command.action === 'captureArmRetake' ? await capture.armRetake(command.captureSessionId, command.sourceActionId, command.review)
      : command.action === 'captureCancelRetake' ? await capture.cancelRetake(command.captureSessionId, command.operationId)
      : await capture.chooseRetake(command.captureSessionId, command.operationId, command.choice, command.replacement);
    if (command.action === 'captureArmRetake' && result?.retake?.pending)
      retireRecording = capture.retakeRecordingRetirement(record.createOperationId, command.captureSessionId, result.retake.pending.operationId);
    const current = await redactionSnapshot(), latest = current.record;
    if (!latest || redactionAuthority(current.connection, latest) !== credential || latest.createOperationId !== record.createOperationId
      || latest.serverReceipt?.id !== command.captureSessionId || !sameCaptureScope(record.scope, latest.scope)
      || !(Date.parse(latest.serverReceipt.recoveryDeadline) > Date.now()) || !['active', 'paused'].includes(latest.serverReceipt.state))
      throw new BrokerError("The original capture changed before this result was confirmed.");
    if (!result || JSON.stringify(result.scope) !== JSON.stringify(latest.scope) || JSON.stringify(result.session) !== JSON.stringify(latest.serverReceipt)
      || JSON.stringify(result.retake) !== JSON.stringify(latest.retake) || JSON.stringify(result.redaction) !== JSON.stringify(latest.redaction)
      || result.pending !== !!latest.pendingAction || result.finishUnknown !== !!latest.finish || JSON.stringify(result.saved) !== JSON.stringify(latest.saved)
      || result.error !== latest.error || result.status !== latest.localState)
      throw new BrokerError("The original capture changed before this result was confirmed.");
    return result;
  } catch (failure) {
    // Rejecting the reply must also close the exact page gate that this arm enabled.
    // Keep durable intent/PNG untouched; no credential retry or unrelated-record rewrite.
    retireRecording?.();
    throw new BrokerError("The original retake result could not be confirmed. Check this capture again.",
      failure instanceof BrokerError || failure instanceof CaptureError ? failure.status : 0);
  }
}
async function captureAction(args: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  switch (args.action) {
    case "captureDestinations": return captureDestinations(args);
    case "captureDestinationReview": return captureDestinationReview(args);
    case "captureFinishDestinationReview": return captureFinishDestinationReview(args);
    case "captureParents": return captureChoices(args, "parents");
    case "captureEntries": return captureChoices(args, "entries");
    case "captureState": await refreshCaptureShortcut(); return capture.state();
    case "capturePause": return capture.pause();
    case "captureResume": return capture.resume(args.retakeOperationId);
    case "captureContinueOnTab": return capture.continueOnTab(args.captureSessionId);
    case "captureCheck": return capture.check();
    case "captureReview": return capture.review();
    case "captureDiscard": { const result = await capture.discard(args.captureSessionId); await clearReviewEdits().catch(() => {}); await editorBroker.clear(); return result; }
    case "captureActions": return capture.actions(args.page);
    case "capturePreview": return capture.preview(args.actionId);
    case "captureFinish": {
      const { action: _action, ...proposal } = args;
      const result = await capture.finish(proposal as unknown as import("./capture-ui-types").CaptureFinishProposal);
      if (result?.saved) await clearReviewEdits().catch(() => {});
      return result;
    }
    case "captureCheckFinish": {
      const result = await capture.checkFinish();
      if (result?.saved) await clearReviewEdits().catch(() => {});
      return result;
    }
    case "captureClearSaved": { const result = await capture.clearSaved(); await editorBroker.clear(); return result; }
    default: throw new CaptureError("This capture action is unavailable.");
  }
}
async function handle(args: Record<string, unknown>) {
  const value = await read();
  if (["verify", "selectDestination", "signout"].includes(String(args.action)) && await capture.blocked()) {
    const pending = await capture.state();
    // A different actor who signed in while recovering must be able to leave
    // their own session, so the original author can authenticate at this origin.
    if (args.action !== "signout" || !value.user || value.user.id === pending?.scope.actorId) throw new BrokerError("Resolve or explicitly discard the original capture before changing destination or connection.");
  }
  switch (args.action) {
    case "extensionRecentContents": return extensionRecentContents(args);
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
      const automatic = !!chrome.storage.session;
      const params = new URLSearchParams({ instanceId: value.instance.id, codeChallenge: value.handoff.challenge, credentialDigest: value.handoff.credentialDigest,
        ...(automatic ? { handoff: "automatic" } : {}) });
      const previousApproval = automatic ? await approvalTab() : null;
      let returnTarget: { id?: number; windowId?: number } | undefined;
      if (automatic) {
        try {
          const active = (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
          returnTarget = previousApproval && currentApproval(value, previousApproval) && active?.id === previousApproval.tabId
            ? { id: previousApproval.returnTabId, windowId: previousApproval.returnWindowId } : active;
        } catch { /* Sign-in stays available without a return target. */ }
        await chrome.storage.session.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
        await chrome.storage.session.remove(approvalTabKey);
      }
      const url = `${value.instance.origin}/extension/connect?${params}`;
      const tab = await chrome.tabs.create({ url });
      if (automatic && typeof tab.id === "number") {
        const binding: ApprovalTabBinding = { tabId: tab.id,
          ...(Number.isSafeInteger(returnTarget?.id) && returnTarget!.id! >= 0 && returnTarget!.id !== tab.id
            ? { returnTabId: returnTarget!.id, ...(Number.isSafeInteger(returnTarget?.windowId) && returnTarget!.windowId! >= 0 ? { returnWindowId: returnTarget!.windowId } : {}) } : {}),
          origin: value.instance.origin, instanceId: value.instance.id,
          codeChallenge: value.handoff.challenge, credentialDigest: value.handoff.credentialDigest };
        await chrome.storage.session.set({ [approvalTabKey]: binding });
        // If the document is still loading, onUpdated attaches the same watcher.
        await watchApprovalTab(tab.id, url).catch(() => {});
      }
      return safe(value);
    }
    case "cancelSignIn": {
      if (value.handoff?.exchangeUnknown) throw new BrokerError("Check the sign-in result before canceling.");
      value.handoff = null; await save(value); await clearApprovalTab(); return safe(value);
    }
    case "exchange": {
      if (!value.instance || !value.handoff || value.credential || value.signoutUnknown) throw new BrokerError("Start sign-in for this instance first.");
      if (value.handoff.exchangeUnknown) throw new BrokerError("Check the original sign-in outcome before submitting again.");
      const code = String(args.code || "").trim(); if (!credentialPattern.test(code)) throw new BrokerError("Paste the complete one-time code from this instance.", 422, { code: "Paste the complete code." });
      const pendingApproval = await approvalTab();
      const completedApproval = pendingApproval && currentApproval(value, pendingApproval) ? pendingApproval : null;
      value.handoff.exchangeUnknown = true; await save(value);
      try {
        const receipt = await api<SessionReceipt>(value.instance.origin, "/api/extension/session/exchange", null, { instanceId: value.instance.id, code, codeVerifier: value.handoff.verifier, credential: value.handoff.credential });
        acceptSession(value, receipt, value.handoff.credential); await save(value); await finishApprovalTab(completedApproval); return safe(value);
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
      if (!value.credential) { clearSession(value); value.handoff = null; await save(value); await clearApprovalTab(); return safe(value); }
      value.signoutUnknown = true; value.user = null; value.organization = null; value.project = null; await save(value);
      try { await api(value.instance.origin, "/api/extension/session/signout", value.credential, {}); }
      catch (failure) { if (!(failure instanceof BrokerError && failure.status === 401)) throw failure; }
      clearSession(value); value.handoff = null; await saveAuthority(value); await clearApprovalTab(); return safe(value);
    }
    default: throw new BrokerError("This extension action is unavailable.");
  }
}
function reply(job: Promise<unknown>, respond: (value: unknown) => void) {
  void job.then(data => respond({ ok: true, data }), failure => respond({ ok: false, error: failure instanceof BrokerError || failure instanceof CaptureError || failure instanceof CaptureStorageError || failure instanceof CapturePageError ? failure.message : "The extension could not confirm this action. Check the original tab and instance.", ...(failure instanceof BrokerError ? { status: failure.status, fields: failure.fields, state: failure.state } : failure instanceof CaptureError ? {status:failure.status} : {}) }));
}
chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  if (!message || typeof message !== "object" || sender.id !== chrome.runtime.id) { respond({ok:false,error:"This action must come from the Ossie extension."}); return false; }
  const args = message as Record<string, unknown>;
  const action = Object.getOwnPropertyDescriptor(args, "action");
  if (!action || !("value" in action) || typeof action.value !== "string") { respond({ok:false,error:"Use a valid extension action.",status:422}); return false; }
  if (args.action === "captureHeartbeat" || args.action === "captureEvent") {
    const job = ready.then(async () => {
      if (args.action === "captureHeartbeat") return capture.heartbeat(sender, args.nonce);
      const event = message as import("./capture-types").CapturePageEvent;
      await capture.event(event, sender);
      if (event.event === "review" || event.event === "controls") {
        // Opening the popup is best effort. The original side panel can already
        // be open, and older browsers may require a click on the toolbar icon.
        try {
          await chrome.action.openPopup({ windowId: sender.tab!.windowId });
        } catch {
          return { accepted: true, openManually: true };
        }
      }
      return { accepted: true };
    });
    reply(job,respond);return true;
  }
  if (action.value === "completePortalSignIn") {
    // This one command is available only to the isolated watcher in the exact
    // approval tab. Ordinary web pages retain no access to the UI dispatcher.
    const code = Object.getOwnPropertyDescriptor(args, "code");
    if (Reflect.ownKeys(args).length !== 2 || !code || !("value" in code) || typeof code.value !== "string") {
      respond({ ok: false, error: "This approval does not match a pending sign-in." }); return false;
    }
    const command = { action: "completePortalSignIn", code: code.value };
    const source = { id: sender.id, origin: sender.origin, url: sender.url, frameId: sender.frameId, tab: sender.tab ? { id: sender.tab.id } : undefined };
    const job = serial.then(async () => {
      await ready;
      const binding = await approvalTab(), value = await read();
      const approvedCode = binding && parsePortalCompletion(command, source, binding, chrome.runtime.id);
      if (!binding || !approvedCode || !currentApproval(value, binding)) throw new BrokerError("This approval does not match a pending sign-in.");
      // An uncertain exchange is checked, never automatically posted again.
      if (value.handoff?.exchangeUnknown) await refresh(value);
      else await handle({ action: "exchange", code: approvedCode });
      return { accepted: true };
    });
    serial = job.catch(() => {}); reply(job, respond); return true;
  }
  const allowedUrls=[chrome.runtime.getURL("popup.html"),chrome.runtime.getURL("sidepanel.html")];
  if (!sender.url || !allowedUrls.includes(sender.url.split("?")[0]!.split("#")[0]!)) { respond({ok:false,error:"This action must come from the Ossie extension."});return false; }
  if (action.value.startsWith('captureStepScreenshot')) {
    try { const command = stepScreenshotCaptureCommand(args); reply(ready.then(() => stepScreenshotAction(command)), respond); }
    catch { reply(Promise.reject(new BrokerError('Use a valid screenshot action for its original intent.', 422)), respond); }
    return true;
  }
  if (['captureEditorPrepare', 'captureEditorReview', 'captureEditorClear'].includes(action.value)) {
    // Exact action-only parsing happens before protected storage or readiness yields.
    try {
      const command = captureEditorCommand(args);
      const job = ready.then(async () => {
        try {
          return command === 'captureEditorPrepare' ? await editorBroker.prepare()
            : command === 'captureEditorReview' ? await editorBroker.review() : (await editorBroker.clear(), null);
        } catch (failure) {
          throw new BrokerError('The editor capture destination could not be confirmed. Review it again before recording.',
            failure instanceof CaptureEditorBrokerError ? failure.status : 0);
        }
      });
      reply(job, respond);
    } catch { reply(Promise.reject(new BrokerError('Use a valid editor capture action.', 422)), respond); }
    return true;
  }
  if (['captureArmRetake', 'captureCancelRetake', 'captureChooseRetake'].includes(action.value)) {
    // Parse/copy before readiness or protected storage yields.
    try { const command = captureRetakeCommand(args); reply(ready.then(() => retakeAction(command)), respond); }
    catch { reply(Promise.reject(new BrokerError("Use the original capture and a valid retake review.", 422)), respond); }
    return true;
  }
  if (action.value === "captureCreateRedaction") {
    respond({ ok: false, error: "Redact screenshots in the portal after saving the draft." });
    return false;
  }
  if (action.value === "captureCheckRedaction" || action.value === "capturePreview" && "redactionOperationId" in args) {
    // Copy the exact recovery request synchronously, before readiness or storage can yield.
    try { const command = redactionCommand(args); reply(ready.then(() => redactionAction(command)), respond); }
    catch (failure) { reply(Promise.reject(failure), respond); }
    return true;
  }
  if (action.value === "captureStart") {
    const { kind, destination, reviewedScope } = structuredClone(args);
    const job = ready.then(() => captureAdmission.workflowStart(() => {
      // Order the last scope check and recording with connection mutations from
      // either surface. An already reviewed Project never silently changes.
      const start = serial.then(async () => {
        const result = await capture.start(kind, destination, reviewedScope);
        await editorBroker.clear();
        return result;
      });
      serial = start.catch(() => {});
      return start;
    }));
    reply(job, respond); return true;
  }
  if (typeof args.action === "string" && args.action.startsWith("capture")) {
    // Local Pause and state reads never wait for the authentication/network queue.
    reply(ready.then(()=>captureAction(args,sender)),respond);return true;
  }
  const job = serial.then(async () => { await ready; return handle(args); });
  serial=job.catch(()=>{});reply(job,respond);return true;
});
chrome.tabs?.onActivated?.addListener(info=>capture.tabChanged(info.tabId,info.windowId));
chrome.tabs?.onUpdated?.addListener((tabId,change,tab)=>{
  capture.tabUpdated(tabId,change,tab);
  const url = change.url ?? (change.status === "complete" ? tab?.url : undefined);
  if (typeof url === "string") {
    const job = serial.then(async () => { await ready; await watchApprovalTab(tabId, url); });
    serial = job.catch(() => {});
  }
});
chrome.tabs?.onRemoved?.addListener(tabId=>{
  capture.tabRemoved(tabId);
  const job = serial.then(async () => { await ready; if ((await approvalTab())?.tabId === tabId) await clearApprovalTab(); });
  serial = job.catch(() => {});
});
chrome.commands?.onCommand?.addListener(command=>{
  if (command === "pause-capture") void ready.then(() => capture.toggleRecordingShortcut()).catch(() => {});
});
void refreshCaptureShortcut();
// Restore the toolbar when Chrome starts a fresh service worker. Register this
// read in the same queue as connection changes so startup cannot apply stale scope.
if (typeof chrome.action?.setIcon === 'function') {
  serial = serial.then(async () => { updateToolbarIcon(await read()); }).catch(() => {});
}
