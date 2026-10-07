import { ApiError } from "./core";
import { DraftValidationError, validateDocumentAnnotations } from "@ossie/shared";
import { captureOperationPattern, exactFields } from "./capture-validation";

export const draftIdPattern = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export function requiredDraftId(value: string) {
  if (!draftIdPattern.test(value)) throw unavailableContent();
  return value;
}
export const FINISH_BODY_BYTES = 512 * 1024;
export const unavailableContent = () => new ApiError(404, "This saved Draft is unavailable.");
export const goneContentOperation = () => new ApiError(410, "This creation operation is no longer available. Start a new operation.");
export function contentIdentity(body: Record<string, unknown>) {
  const fields: Record<string, string> = {};
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const summary = typeof body.summary === "string" ? body.summary : "";
  if (!title || title.length > 255 || title.includes("\0")) fields.title = "Enter a title of 1–255 characters.";
  if (typeof body.summary !== "string" || summary.length > 2000 || summary.includes("\0")) fields.summary = "Use summary text of at most 2,000 characters.";
  if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
  return { title, summary };
}
export function contentOperation(value: unknown): string {
  if (typeof value !== "string" || !captureOperationPattern.test(value)) throw new ApiError(422, "Use a valid creation operation.");
  return value;
}
export function contentKind(value: unknown): "document" | "demo" {
  if (value !== "document" && value !== "demo") throw new ApiError(422, "Choose Document or Demo.");
  return value;
}
export async function finishBody(request: Request, limit = FINISH_BODY_BYTES) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new ApiError(415, "Submit JSON data.");
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  if (reader) {
    let interrupt!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { interrupt = reject; });
    const stop = () => { interrupt(new ApiError(408, "The review was interrupted. Check its operation before retrying.")); void reader.cancel().catch(() => {}); };
    const timer = setTimeout(stop, 60000);
    request.signal.addEventListener("abort", stop, { once: true });
    try {
      if (request.signal.aborted) stop();
      for (;;) {
        const { value, done } = await Promise.race([reader.read(), interrupted]);
        if (done) break;
        size += value.byteLength;
        if (size > limit) { void reader.cancel().catch(() => {}); throw new ApiError(413, "The capture review is too large."); }
        chunks.push(value);
      }
    } finally { clearTimeout(timer); request.signal.removeEventListener("abort", stop); }
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks, size).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new ApiError(400, "The capture review is invalid."); }
}
export function reviewedCaptureActions(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 200) throw new ApiError(422, "Review 1–200 confirmed actions.");
  const ids = new Set<string>();
  return value.map(raw => {
    exactFields(raw, ["actionId", "instruction", "altText", "includeSourceLink", "annotations", "redactionOperationId"]);
    if (typeof raw.actionId !== "string" || !draftIdPattern.test(raw.actionId) || ids.has(raw.actionId)) throw new ApiError(422, "Review distinct confirmed actions from this capture.");
    ids.add(raw.actionId);
    if (typeof raw.instruction !== "string" || typeof raw.altText !== "string") throw new ApiError(422, "Review instruction and image accessibility text.");
    const instruction = raw.instruction.trim(), altText = raw.altText.trim();
    if (!instruction || instruction.length > 1000 || !altText || altText.length > 1000 || instruction.includes("\0") || altText.includes("\0")) throw new ApiError(422, "Use instruction and alt text of 1–1,000 characters.");
    if (Object.hasOwn(raw, "includeSourceLink") && typeof raw.includeSourceLink !== "boolean") throw new ApiError(422, "Choose whether to include the source link.");
    if (Object.hasOwn(raw, "redactionOperationId") && (typeof raw.redactionOperationId !== "string" || !captureOperationPattern.test(raw.redactionOperationId))) throw new ApiError(422, "Review a valid screenshot redaction operation.");
    let annotations;
    if (Object.hasOwn(raw, "annotations")) {
      try { annotations = validateDocumentAnnotations(raw.annotations); }
      catch (error) {
        if (error instanceof DraftValidationError) throw new ApiError(422, "Review valid source-relative screenshot annotations.");
        throw error;
      }
    }
    // Legacy omission must stay absent: existing Finish receipts hash this exact shape.
    return { actionId: raw.actionId, instruction, altText, ...(Object.hasOwn(raw, "includeSourceLink") ? { includeSourceLink: raw.includeSourceLink as boolean } : {}),
      ...(Object.hasOwn(raw, "annotations") ? { annotations: annotations! } : {}),
      ...(Object.hasOwn(raw, "redactionOperationId") ? { redactionOperationId: (raw.redactionOperationId as string).toLowerCase() } : {}) };
  });
}
export function finishProposal(body: Record<string, unknown>) {
  exactFields(body, ["operationId", "revision", "destination", "title", "summary", "actions"]);
  const operationId = contentOperation(body.operationId);
  const identity = contentIdentity(body);
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) throw new ApiError(422, "Review the current Capture Session revision.");
  exactFields(body.destination, ["type", "kind"]);
  if (body.destination.type !== "new") throw new ApiError(422, "Finish into a new Document or Demo.");
  const kind = contentKind(body.destination.kind);
  const actions = reviewedCaptureActions(body.actions);
  if (kind === "demo" && actions.some(action => Object.hasOwn(action, "includeSourceLink"))) throw new ApiError(422, "Source links are supported for captured Document Steps.");
  if (kind === "demo" && actions.some(action => Object.hasOwn(action, "annotations"))) throw new ApiError(422, "Screenshot annotations are supported for captured Document Steps.");
  return { operationId, revision: Number(body.revision), destination: { type: "new" as const, kind }, ...identity, actions };
}
