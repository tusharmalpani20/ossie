import { canonicalCaptureRedactionProposal, validateCaptureRedactionOperation, validateCaptureDestination, validateDocumentAnnotations, type CaptureDestination, type CaptureRedactionProposal } from '@ossie/shared';
import type { CaptureRecord, CaptureMetadata } from "./capture-types";
import { validateCaptureRetakeRecovery } from "./capture-retake";
import { normalizeInstanceOrigin } from "./instance-origin";

export const CAPTURE_STORAGE_KEY = "ossie.capture";
export const CAPTURE_MAX_PNG_BYTES = 6 * 1024 * 1024;
export const CAPTURE_MAX_STORED_BYTES = 9 * 1024 * 1024;
export type CaptureStorageAdapter = {
  get(key: string): Promise<Record<string, unknown>>;
  set(value: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
};
export class CaptureStorageError extends Error {}
const invalid = () => new CaptureStorageError("The saved capture needs repair. Keep its original destination until recovery is resolved.");
const id = (value: unknown) => typeof value === "string" && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text = (value: unknown, max: number, required = false) => typeof value === "string" && value.length <= max && !value.includes("\0") && (!required || value.trim().length > 0);
const integer = (value: unknown, min = 1, max = Number.MAX_SAFE_INTEGER) => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const date = (value: unknown) => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
function object(value: unknown, fields: string[], optional: string[] = []): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key) && !optional.includes(key)) || fields.some(key => !Object.hasOwn(value, key))) throw invalid();
}
function redactionObject(value: unknown, fields: string[]): asserts value is Record<string, unknown> {
  object(value, fields);
  const prototype = Object.getPrototypeOf(value), descriptors = Object.getOwnPropertyDescriptors(value);
  if ((prototype !== Object.prototype && prototype !== null) || Reflect.ownKeys(value).length !== fields.length
    || fields.some(key => !descriptors[key]?.enumerable || !('value' in descriptors[key]!))) throw invalid();
}
function redactionRecovery(value: unknown, record: Record<string, unknown>) {
  redactionObject(value, ['pending', 'results']);
  if (!Array.isArray(value.results) || value.results.length > 200) throw invalid();
  const session = record.serverReceipt as CaptureRecord['serverReceipt'];
  if (value.pending !== null) {
    if (!session || !['active', 'paused'].includes(session.state) || !['reviewing', 'interrupted', 'paused'].includes(String(record.localState))
      || record.pendingAction !== null || record.finish !== null) throw invalid();
    redactionObject(value.pending, ['operationId', 'proposal']);
    if (!uuid(value.pending.operationId)) throw invalid();
    redactionObject(value.pending.proposal, ['actionId', 'sourceAssetId', 'region', 'confirmation']);
    try { canonicalCaptureRedactionProposal({ ...(value.pending.proposal as CaptureRedactionProposal), captureSessionId: session.id }); }
    catch { throw invalid(); }
  }
  const actions = new Set<string>(), operations = new Set<string>();
  for (const result of value.results) {
    if (!session) throw invalid();
    redactionObject(result, ['operationId', 'captureSessionId', 'actionId', 'sourceAssetId', 'assetId', 'proposalDigest', 'width', 'height', 'createdAt']);
    // Persistence checks receipt shape/scope. Only the server can attest the digest and original asset association.
    const parsed = validateCaptureRedactionOperation(result, { operationId: result.operationId as string,
      captureSessionId: session.id, actionId: result.actionId as string, sourceAssetId: result.sourceAssetId as string, proposalDigest: result.proposalDigest as string });
    if (!parsed || actions.has(parsed.actionId) || operations.has(parsed.operationId)) throw invalid();
    actions.add(parsed.actionId); operations.add(parsed.operationId);
  }
}
function destination(value: { kind: unknown; destination?: unknown }): CaptureDestination {
  try {
    const parsed = validateCaptureDestination(Object.hasOwn(value, 'destination') ? value.destination : { type: 'new', kind: value.kind });
    if (parsed.kind !== value.kind) throw invalid();
    return parsed;
  } catch { throw invalid(); }
}
function sameDestination(a: CaptureDestination, b: CaptureDestination) {
  // The shared parser copies fields in canonical order, independently of input JSON key order.
  return JSON.stringify(a) === JSON.stringify(b);
}
function sanitizedSource(value: unknown) {
  if (value === null) return true;
  if (!text(value, 2048, true)) return false;
  try {
    const parsed = new URL(value as string);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password && !parsed.search && !parsed.hash && parsed.href === value;
  } catch { return false; }
}
function metadata(value: unknown): asserts value is CaptureMetadata {
  object(value, ["instruction", "pageTitle", "sourceUrl", "viewport", "click", "target", "capturedAt"]);
  if (!text(value.instruction, 1000, true) || !text(value.pageTitle, 255) || !sanitizedSource(value.sourceUrl) || !date(value.capturedAt)) throw invalid();
  object(value.viewport, ["width", "height"]); object(value.click, ["x", "y"]); object(value.target, ["tag", "role"]);
  const point = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
  if (!integer(value.viewport.width, 1, 32768) || !integer(value.viewport.height, 1, 32768) || !point(value.click.x) || !point(value.click.y)) throw invalid();
  if (!["a", "button", "input", "select", "textarea", "label", "summary", "div", "span", "img", "other"].includes(String(value.target.tag)) ||
    !(value.target.role === null || ["button", "link", "checkbox", "radio", "menuitem", "tab", "textbox", "combobox", "option", "switch", "slider"].includes(String(value.target.role)))) throw invalid();
}
export function pngByteSize(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("data:image/png;base64,")) throw invalid();
  const encoded = value.slice(22);
  if (!encoded || encoded.length % 4 !== 0 || encoded.length > Math.ceil(CAPTURE_MAX_PNG_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new CaptureStorageError("The screenshot exceeds the 6 MiB device recovery limit or is invalid. Capture is paused.");
  const bytes = atob(encoded);
  if (btoa(bytes) !== encoded || bytes.length > CAPTURE_MAX_PNG_BYTES || bytes.length < 8 || [..."\x89PNG\r\n\x1a\n"].some((byte, index) => bytes.charCodeAt(index) !== byte.charCodeAt(0))) throw invalid();
  return bytes.length;
}
export function validateCaptureRecord(raw: unknown): CaptureRecord {
  object(raw, ["version", "scope", "createOperationId", "serverReceipt", "localState", "pendingAction", "finish", "saved", "error"], ["redaction", "retake"]);
  if (raw.version !== 1 || !uuid(raw.createOperationId) || !["paused", "recording", "interrupted", "reviewing", "finalizing", "saved"].includes(String(raw.localState)) || !(raw.error === null || text(raw.error, 1000))) throw invalid();
  object(raw.scope, ["instanceId", "origin", "actorId", "organizationId", "projectId", "kind", "instanceLabel", "organizationName", "projectName"], ["destination"]);
  const scope = raw.scope;
  if (![scope.instanceId, scope.actorId, scope.organizationId, scope.projectId].every(id) || !["document", "demo"].includes(String(scope.kind)) || ![scope.instanceLabel, scope.organizationName, scope.projectName].every(v => text(v, 120, true))) throw invalid();
  try { if (typeof scope.origin !== "string" || normalizeInstanceOrigin(scope.origin).origin !== scope.origin) throw invalid(); } catch { throw invalid(); }
  const originalDestination = destination(scope as { kind: unknown; destination?: unknown });
  if (raw.serverReceipt !== null) {
    object(raw.serverReceipt, ["id", "instanceId", "origin", "organizationId", "projectId", "kind", "state", "revision", "confirmedCount", "startedAt", "updatedAt", "recoveryDeadline", "contentId", "finishedAt"], ["destination"]);
    const receipt = raw.serverReceipt;
    const receivedDestination = destination(receipt as { kind: unknown; destination?: unknown });
    if (!sameDestination(originalDestination, receivedDestination)) throw invalid();
    if (!id(receipt.id) || receipt.instanceId !== scope.instanceId || receipt.origin !== scope.origin || receipt.organizationId !== scope.organizationId || receipt.projectId !== scope.projectId || receipt.kind !== scope.kind ||
      !["active", "paused", "discarded", "expired", "finished"].includes(String(receipt.state)) || !integer(receipt.revision) || !integer(receipt.confirmedCount, 0) || ![receipt.startedAt, receipt.updatedAt, receipt.recoveryDeadline].every(date) ||
      !(receipt.contentId === null || id(receipt.contentId)) || !(receipt.finishedAt === null || date(receipt.finishedAt)) ||
      (receipt.state === "finished" ? !receipt.contentId || !receipt.finishedAt : receipt.contentId !== null || receipt.finishedAt !== null)) throw invalid();
    if (raw.serverReceipt.state === 'finished' && originalDestination.type === 'existing'
      && raw.serverReceipt.contentId !== originalDestination.contentId) throw invalid();
  }
  if (raw.pendingAction !== null) {
    object(raw.pendingAction, ["operationId", "metadata", "pngDataUrl"]);
    if (!uuid(raw.pendingAction.operationId)) throw invalid();
    metadata(raw.pendingAction.metadata); pngByteSize(raw.pendingAction.pngDataUrl);
  }
  if (raw.finish !== null) {
    object(raw.finish, ["operationId", "proposal"]);
    object(raw.finish.proposal, originalDestination.type === "existing" ? ["operationId", "revision", "destination", "actions"] : ["operationId", "revision", "destination", "title", "summary", "actions"]);
    const proposal = raw.finish.proposal;
    let finishDestination: CaptureDestination;
    try { finishDestination = validateCaptureDestination(proposal.destination); } catch { throw invalid(); }
    if (finishDestination.kind !== scope.kind || finishDestination.type !== originalDestination.type) throw invalid();
    if (originalDestination.type === 'existing') {
      if (finishDestination.type !== 'existing' || finishDestination.contentId !== originalDestination.contentId
        || JSON.stringify(finishDestination.placement) !== JSON.stringify(originalDestination.placement)) throw invalid();
    } else if (!text(proposal.title, 255, true) || !text(proposal.summary, 2000)) throw invalid();
    if (!uuid(raw.finish.operationId) || proposal.operationId !== raw.finish.operationId || !integer(proposal.revision) || !Array.isArray(proposal.actions) || proposal.actions.length < 1 || proposal.actions.length > 200 || new TextEncoder().encode(JSON.stringify(proposal)).byteLength > 512 * 1024) throw invalid();
    const ids = new Set<string>();
    for (const action of proposal.actions) {
      object(action, ["actionId", "instruction", "altText"], ["includeSourceLink", "annotations", "redactionOperationId"]);
      // Presence matters: do not insert a default into an immutable legacy proposal.
      if (Object.hasOwn(action, "includeSourceLink") && (scope.kind !== "document" || typeof action.includeSourceLink !== "boolean")) throw invalid();
      if (Object.hasOwn(action, "redactionOperationId") && !uuid(action.redactionOperationId)) throw invalid();
      if (Object.hasOwn(action, "annotations")) {
        if (scope.kind !== "document") throw invalid();
        try { validateDocumentAnnotations(action.annotations); } catch { throw invalid(); }
      }
      if (!id(action.actionId) || ids.has(action.actionId as string) || !text(action.instruction, 1000, true) || !text(action.altText, 1000, true)) throw invalid();
      ids.add(action.actionId as string);
    }
  }
  if (raw.finish && raw.pendingAction) throw invalid();
  if (Object.hasOwn(raw, 'redaction')) {
    const descriptor = Object.getOwnPropertyDescriptor(raw, 'redaction')!;
    if (!descriptor.enumerable || !('value' in descriptor)) throw invalid();
    redactionRecovery(descriptor.value, raw);
  }
  if (Object.hasOwn(raw, 'retake')) {
    const descriptor = Object.getOwnPropertyDescriptor(raw, 'retake')!;
    if (!descriptor.enumerable || !('value' in descriptor)) throw invalid();
    try { validateCaptureRetakeRecovery(descriptor.value, raw as unknown as CaptureRecord); } catch { throw invalid(); }
  }
  if (raw.saved !== null) {
    object(raw.saved, ["id", "kind", "title", "portalPath"]);
    if (!id(raw.saved.id) || raw.saved.kind !== scope.kind || !text(raw.saved.title, 255, true) || !text(raw.saved.portalPath, 2048, true) || !(raw.saved.portalPath as string).startsWith("/") || (raw.saved.portalPath as string).startsWith("//") || (raw.saved.portalPath as string).includes("\\")) throw invalid();
    if (new URL(raw.saved.portalPath as string, scope.origin as string).origin !== scope.origin) throw invalid();
    if (originalDestination.type === 'existing' && raw.saved.id !== originalDestination.contentId) throw invalid();
  }
  if (raw.localState === "saved" && (!raw.saved || raw.pendingAction || raw.finish)) throw invalid();
  if (new TextEncoder().encode(JSON.stringify(raw)).byteLength > CAPTURE_MAX_STORED_BYTES) throw new CaptureStorageError("The capture exceeds the device recovery budget. Capture is paused.");
  return structuredClone(raw) as CaptureRecord;
}
const scopeFields = ["instanceId", "origin", "actorId", "organizationId", "projectId", "kind"] as const;
export function sameCaptureScope(a: CaptureRecord["scope"], b: CaptureRecord["scope"]) { return scopeFields.every(key => a[key] === b[key]) && sameDestination(destination(a), destination(b)); }
export class CaptureStorage {
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private adapter: CaptureStorageAdapter = chrome.storage.local) {}
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.serial.then(job); this.serial = result.catch(() => {}); return result;
  }
  private async current(): Promise<CaptureRecord | null> {
    const raw = (await this.adapter.get(CAPTURE_STORAGE_KEY))[CAPTURE_STORAGE_KEY];
    return raw === undefined ? null : validateCaptureRecord(raw);
  }
  read(options: { restart?: boolean } = {}): Promise<CaptureRecord | null> {
    return this.queue(async () => {
      const value = await this.current();
      if (value && options.restart && value.localState === "recording") {
        value.localState = "paused";
        // Startup never returns recording authority, even if writing its paused
        // status fails. Existing durable pending bytes stay untouched on failure.
        try { await this.adapter.set({ [CAPTURE_STORAGE_KEY]: value }); }
        catch { throw new CaptureStorageError("Capture is paused, but device storage could not confirm its status. Keep the original recovery item."); }
      }
      return value;
    });
  }
  save(record: CaptureRecord, expectedCreateOperationId: string | null): Promise<void> {
    let value: CaptureRecord;
    try { value = validateCaptureRecord(record); } catch (error) { return Promise.reject(error); }
    return this.queue(async () => {
      const previous = await this.current();
      if ((previous?.createOperationId || null) !== expectedCreateOperationId || previous && (value.createOperationId !== previous.createOperationId || !sameCaptureScope(value.scope, previous.scope))) throw new CaptureStorageError("This capture changed. Check its original recovery item before saving another proposal.");
      if (previous?.serverReceipt && (!value.serverReceipt || previous.serverReceipt.id !== value.serverReceipt.id || value.serverReceipt.revision < previous.serverReceipt.revision || value.serverReceipt.confirmedCount < previous.serverReceipt.confirmedCount)) throw invalid();
      for (const field of ["pendingAction", "finish"] as const) {
        if (previous?.[field] && value[field] && JSON.stringify(previous[field]) !== JSON.stringify(value[field])) throw new CaptureStorageError("Resolve the original pending operation before replacing its proposal.");
      }
      if (previous?.retake) {
        // Keep immutable candidate identities hidden across every later review.
        // Only an acknowledged Finish or whole-item clear retires this recovery map.
        if (!value.retake) {
          if (value.localState !== 'saved' || !value.saved || value.serverReceipt?.state !== 'finished'
            || value.serverReceipt.contentId !== value.saved.id || value.pendingAction || value.finish)
            throw new CaptureStorageError("Keep the original retake recovery until its saved result is confirmed.");
        } else {
          const oldResults = previous.retake.results, nextResults = value.retake.results;
          if (nextResults.length < oldResults.length || oldResults.some((result, index) => {
            const next = nextResults[index]!;
            return result.sourceActionId !== next.sourceActionId || result.candidateActionId !== next.candidateActionId
              || result.operationId !== next.operationId || result.choice !== null && result.choice !== next.choice;
          })) throw new CaptureStorageError("Keep the confirmed retake associations and choices until the capture is saved.");
        }
      }
      if (previous?.retake?.pending && value.retake?.pending
        && JSON.stringify(previous.retake.pending) !== JSON.stringify(value.retake.pending)) throw new CaptureStorageError("Resolve the original pending operation before replacing its proposal.");
      if (previous?.redaction?.pending && value.redaction?.pending
        && JSON.stringify(previous.redaction.pending) !== JSON.stringify(value.redaction.pending)) throw new CaptureStorageError("Resolve the original pending operation before replacing its proposal.");
      if (value.redaction?.pending && JSON.stringify(previous?.redaction?.results ?? []) !== JSON.stringify(value.redaction.results)) throw new CaptureStorageError("Resolve the pending redaction before changing its confirmed results.");
      try { await this.adapter.set({ [CAPTURE_STORAGE_KEY]: value }); }
      catch { throw new CaptureStorageError("Device storage could not save this capture. Capture is paused; the previous durable recovery item remains."); }
    });
  }
  clear(expectedCreateOperationId: string): Promise<void> {
    return this.queue(async () => {
      const previous = await this.current();
      if (!previous) return;
      if (previous.createOperationId !== expectedCreateOperationId) throw new CaptureStorageError("This capture changed. Keep its original recovery item.");
      try { await this.adapter.remove(CAPTURE_STORAGE_KEY); }
      catch { throw new CaptureStorageError("Device storage could not discard the recovery item. Keep its original destination."); }
    });
  }
}
