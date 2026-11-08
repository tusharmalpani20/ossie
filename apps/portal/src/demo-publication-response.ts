import { DRAFT_MAX_ACTIONS, DRAFT_MAX_CANONICAL_BYTES, DRAFT_BODY_MAX_CHARACTERS, validateCanonicalDraftBody, validateDemoCardInput, validateDemoTextNoteInput, validateDemoGuideDestination, validateDemoHighlightSave, validateDocumentCrop, validateDraftCover, type DemoDraft } from "@ossie/shared";
import { ApiError } from "./api";

function exact(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).length !== keys.length ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new Error("The publication response could not be confirmed.");
  return value as Record<string, unknown>;
}
export type DemoPublicationRequest = <T>(path: string, body?: unknown, options?: { signal: AbortSignal }) => Promise<T>;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
/** Abort also settles an ignored transport or stalled stream; late bytes cannot confirm a copy. */
async function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) throw new ApiError("The publication request was closed.");
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(new ApiError("The publication request was closed."));
    signal.addEventListener("abort", cancel, { once: true });
  });
  try { return await Promise.race([promise, cancelled]); }
  finally { signal.removeEventListener("abort", cancel); }
}
/** Private publication responses are bounded and cancellable without changing the general API. */
export async function demoPublicationRequest<T>(path: string, body?: unknown, options?: { signal: AbortSignal }): Promise<T> {
  let response: Response;
  try {
    if (options?.signal.aborted) throw new ApiError("The publication request was closed.");
    const pending = fetch(path, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body), signal: options?.signal });
    pending.then(response => { if (options?.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
    response = await abortable(pending, options?.signal);
  } catch { throw new ApiError("The connection ended before we could confirm the result."); }
  // These headers establish authority independently of an unreadable error body.
  // Do not let a body deadline downgrade a definite denial into an unknown write.
  if ([401, 403, 404].includes(response.status)) {
    void response.body?.cancel().catch(() => {});
    throw new ApiError("This Demo is unavailable.", response.status);
  }
  const reader = response.body?.getReader();
  try {
    if (response.redirected || response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") throw Error();
    const length = response.headers.get("Content-Length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)) throw Error();
    const chunks: Uint8Array[] = []; let size = 0;
    if (!reader) throw Error();
    while (true) { const {done, value} = await abortable(reader.read(), options?.signal); if (done) break; size += value.byteLength; if (size > MAX_RESPONSE_BYTES) throw Error(); chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!response.ok) {
      const error = data as { error?: unknown; fields?: Record<string,string>; };
      throw new ApiError(typeof error?.error === "string" ? error.error : "The request failed. Try again.", response.status, error?.fields);
    }
    return data as T;
  } catch (error) {
    await reader?.cancel().catch(() => {});
    // HTTP authority is definite even when its error body is malformed. A POST
    // success with invalid/oversized bytes cannot establish failure or absence.
    if (error instanceof ApiError) throw error;
    if ([401, 403, 404].includes(response.status)) throw new ApiError("This Demo is unavailable.", response.status);
    throw new ApiError("The server response could not be confirmed.");
  } finally { reader?.releaseLock(); }
}
export function validateDemoPublicationDraft(raw: unknown): asserts raw is DemoDraft {
  validateDemoDraftSnapshot(raw, false);
}
/** A private Draft may have repairable whitespace labels or missing destinations.
 * Validate saved structure without imposing Publication readiness. */
export function validateDemoPreviewDraft(raw: unknown): asserts raw is DemoDraft {
  validateDemoDraftSnapshot(raw, true);
}
function validateDemoDraftSnapshot(raw: unknown, repairableLabels: boolean): asserts raw is DemoDraft {
  const draft = exact(raw, ["schemaVersion", "kind", "title", "summary", "cover", "chapters"]);
  if (draft.schemaVersion !== 1 || draft.kind !== "demo" ||
    new TextEncoder().encode(JSON.stringify(raw)).byteLength > DRAFT_MAX_CANONICAL_BYTES) throw Error("The saved Demo could not be confirmed.");
  validateDraftCover(draft.cover);
  const label = (value: unknown, maximum: number, minimum = 1, unicode = true) => {
    if (typeof value !== "string" || value.length < minimum || value.length > maximum || value.includes("\0") ||
      minimum > 0 && !repairableLabels && !value.trim() || unicode && /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) throw Error("The saved Demo could not be confirmed.");
  };
  label(draft.title, 255, 1, false); label(draft.summary, 2000, 0, false);
  const list = (value: unknown, minimum = 0): unknown[] => {
    if (!Array.isArray(value) || value.length < minimum || value.length > DRAFT_MAX_ACTIONS) throw Error("The saved Demo could not be confirmed.");
    return value;
  };
  const ids = new Set<string>();
  const id = (value: unknown, unique = true) => {
    if (typeof value !== "string" || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value) || unique && ids.has(value)) throw Error("The saved Demo could not be confirmed.");
    if (unique) ids.add(value);
  };
  let screens = 0, overlays = 0;
  for (const item of list(draft.chapters, 1)) {
    const chapter = exact(item, ["id", "title", "screens"]); id(chapter.id); label(chapter.title, 255);
    for (const item of list(chapter.screens)) {
      if (++screens > DRAFT_MAX_ACTIONS) throw Error("The saved Demo could not be confirmed.");
      const card = !!item && typeof item === "object" && Object.hasOwn(item, "cardKind");
      const screen = exact(item, card ? ["id", "title", "cardKind", "body", "overlays"] : ["id", "title", "assetId", "altText", "width", "height", "fit", "overlays", ...(item && typeof item === "object" && Object.hasOwn(item, "crop") ? ["crop"] : [])]);
      id(screen.id);
      if (card) {
        const actions = list(screen.overlays, 1);
        if (actions.length !== 1) throw Error("The saved Demo could not be confirmed.");
        const action = exact(actions[0], ["id", "type", "title", "accessibleText", "rect", "trigger", "enabled", "destination", "style"]);
        const rect = exact(action.rect, ["x", "y", "width", "height"]);
        if (action.type !== "cta" || action.trigger !== "click" || action.enabled !== true || rect.x !== 0 || rect.y !== 0 || rect.width !== 1 || rect.height !== 1) throw Error("The saved Demo could not be confirmed.");
        // Guard through the shared card grammar without replacing saved literals.
        validateDemoCardInput({cardKind:screen.cardKind,title:screen.title,body:screen.body,action:{title:action.title,accessibleText:action.accessibleText,style:action.style,destination:action.destination}});
      } else {
        id(screen.assetId, false); label(screen.title, 1000); label(screen.altText, 1000);
        if (screen.fit !== "contain" || [screen.width, screen.height].some(value => !Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > 32768)) throw Error("The saved Demo could not be confirmed.");
        if (Object.hasOwn(screen, "crop")) validateDocumentCrop(screen.crop);
      }
      for (const item of list(screen.overlays)) {
        if (++overlays > DRAFT_MAX_ACTIONS) throw Error("The saved Demo could not be confirmed.");
        if (item && typeof item === "object" && "type" in item && item.type === "text") {
          const note = exact(item, ["id", "type", "title", "body", "rect", "enabled"]);
          id(note.id);
          if (note.enabled !== true) throw Error("The saved Demo could not be confirmed.");
          // Initial validation is used only as a guard; preserve saved literals.
          validateDemoTextNoteInput({ title: note.title, rect: note.rect });
          validateCanonicalDraftBody(note.body);
          continue;
        }
        if (item && typeof item === "object" && "type" in item && item.type === "highlight") {
          const highlight = exact(item, ["id", "type", "title", "tooltip", "rect", "style", "intensity", "color", "enabled"]);
          id(highlight.id);
          if (highlight.enabled !== true) throw Error("The saved Demo could not be confirmed.");
          exact(highlight.rect, ["x", "y", "width", "height"]);
          validateDemoHighlightSave({ title: highlight.title, tooltip: highlight.tooltip, rect: highlight.rect, style: highlight.style, intensity: highlight.intensity, color: highlight.color });
          continue;
        }
        if (item && typeof item === "object" && "type" in item && item.type === "cta") {
          const cta = exact(item, ["id", "type", "title", "accessibleText", "rect", "trigger", "enabled", "destination", "style"]);
          id(cta.id); label(cta.title, 1000); label(cta.accessibleText, 1000);
          const rect = exact(cta.rect, ["x", "y", "width", "height"]);
          const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
          if (!finite(rect.x) || !finite(rect.y) || !finite(rect.width) || !finite(rect.height) || rect.x < 0 || rect.y < 0 || rect.width <= 0 || rect.height <= 0 || rect.x + rect.width > 1 || rect.y + rect.height > 1 || cta.trigger !== "click" || cta.enabled !== true || (cta.style !== "primary" && cta.style !== "neutral")) throw Error("The saved Demo could not be confirmed.");
          if (validateDemoGuideDestination(cta.destination).type === "none") throw Error("Invalid CTA destination.");
          continue;
        }
        const guide = exact(item, ["id", "type", "title", "body", "accessibleText", "point", "trigger", "enabled", "destination", ...(Object.hasOwn(item as object, "appearance") ? ["appearance"] : [])]);
        id(guide.id); label(guide.title, 1000); label(guide.accessibleText, 1000); label(guide.body, DRAFT_BODY_MAX_CHARACTERS, 0);
        const point = exact(guide.point, ["x", "y"]);
        if (guide.type !== "guide" || guide.trigger !== "click" || guide.enabled !== true || [point.x,point.y].some(value => typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)) throw Error("The saved Demo could not be confirmed.");
        validateDemoGuideDestination(guide.destination);
        if (Object.hasOwn(guide, "appearance")) {
          const appearance = exact(guide.appearance, ["placement", "pointerVisible"]);
          if (!["auto", "top", "right", "bottom", "left"].includes(appearance.placement as string) || typeof appearance.pointerVisible !== "boolean" ||
            appearance.placement === "auto" && appearance.pointerVisible === true) throw Error("The saved Demo could not be confirmed.");
        }
      }
    }
  }
}
