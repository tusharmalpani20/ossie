import { ApiError } from "./core";
import { decodeMediaImage } from "./media-image";
import type { MediaStorage } from "./media-storage";

export const CAPTURE_TRANSPORT_ALLOWANCE = 16384 + 8192;
export const CAPTURE_RETENTION_DAYS = 30;
export const CAPTURE_BODY_TIMEOUT_MS = 60000;
export const captureOperationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function exactFields(value: unknown, fields: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) throw new ApiError(422, "Submit only supported capture fields.");
}
function invalid(): never { throw new ApiError(422, "Check the capture metadata, viewport and click position."); }
function integer(value: unknown) { return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 32768; }
function position(value: unknown) { return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1; }
function source(value: unknown) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 4096) return invalid();
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return invalid();
    url.username = ""; url.password = ""; url.search = ""; url.hash = "";
    const sanitized = url.toString();
    if (sanitized.length > 2048) return invalid();
    return sanitized;
  } catch { return invalid(); }
}
export function captureMetadata(raw: unknown) {
  exactFields(raw, ["instruction", "pageTitle", "sourceUrl", "viewport", "click", "target", "capturedAt"]);
  if (typeof raw.instruction !== "string" || !raw.instruction.trim() || raw.instruction.trim().length > 1000 || raw.instruction.includes("\0") || typeof raw.pageTitle !== "string" || raw.pageTitle.length > 255 || raw.pageTitle.includes("\0")) return invalid();
  exactFields(raw.viewport, ["width", "height"]); exactFields(raw.click, ["x", "y"]); exactFields(raw.target, ["tag", "role"]);
  if (!integer(raw.viewport.width) || !integer(raw.viewport.height) || !position(raw.click.x) || !position(raw.click.y)) return invalid();
  const tags = ["a", "button", "input", "select", "textarea", "label", "summary", "div", "span", "img", "other"];
  const roles = ["button", "link", "checkbox", "radio", "menuitem", "tab", "textbox", "combobox", "option", "switch", "slider"];
  if (typeof raw.target.tag !== "string" || !tags.includes(raw.target.tag) || !(raw.target.role === null || typeof raw.target.role === "string" && roles.includes(raw.target.role))) return invalid();
  if (typeof raw.capturedAt !== "string" || raw.capturedAt.length > 40 || !Number.isFinite(Date.parse(raw.capturedAt))) return invalid();
  return { instruction: raw.instruction.trim(), pageTitle: raw.pageTitle, sourceUrl: source(raw.sourceUrl),
    viewport: { width: raw.viewport.width as number, height: raw.viewport.height as number },
    click: { x: raw.click.x as number, y: raw.click.y as number }, target: { tag: raw.target.tag, role: raw.target.role as string | null }, capturedAt: new Date(raw.capturedAt).toISOString() };
}
export async function captureMultipart(request: Request, storage: MediaStorage) {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) throw new ApiError(415, "Submit one screenshot and capture metadata.");
  const reader = request.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  if (reader) {
    let rejectRead!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectRead = reject; });
    const interrupt = () => { rejectRead(new ApiError(408, "Capture upload was interrupted. Check the original action before retrying.")); void reader.cancel().catch(() => {}); };
    const timer = setTimeout(interrupt, CAPTURE_BODY_TIMEOUT_MS);
    request.signal.addEventListener("abort", interrupt, { once: true });
    try {
      if (request.signal.aborted) interrupt();
      for (;;) {
        const { value, done } = await Promise.race([reader.read(), interrupted]); if (done) break;
        size += value.byteLength;
        if (size > storage.maxFileBytes + CAPTURE_TRANSPORT_ALLOWANCE) { void reader.cancel().catch(() => {}); throw new ApiError(413, "This capture exceeds the deployment upload limit."); }
        chunks.push(value);
      }
    } finally { clearTimeout(timer); request.signal.removeEventListener("abort", interrupt); }
  }
  let form: FormData;
  try { form = await new Request(request.url, { method: "POST", headers: request.headers, body: Buffer.concat(chunks, size) }).formData(); }
  catch { throw new ApiError(400, "The capture upload is invalid."); }
  if ([...form.keys()].some(key => !["metadata", "screenshot"].includes(key)) || form.getAll("metadata").length !== 1 || form.getAll("screenshot").length !== 1) throw new ApiError(422, "Submit exactly one screenshot and metadata record.");
  const value = form.get("metadata"); const screenshot = form.get("screenshot");
  if (typeof value !== "string" || Buffer.byteLength(value) > 16384 || !(screenshot instanceof File)) throw new ApiError(422, "Submit bounded JSON metadata and one image file.");
  if (screenshot.size > storage.maxFileBytes) throw new ApiError(413, "This screenshot exceeds the deployment upload limit.");
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(screenshot.type)) throw new ApiError(415, "Use a PNG, JPEG, WebP, or GIF screenshot.");
  if (!screenshot.name || screenshot.name.length > 255 || /[\x00-\x1f\x7f]/.test(screenshot.name)) throw new ApiError(422, "Choose a valid screenshot filename.");
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new ApiError(400, "The capture metadata is invalid."); }
  return { metadata: captureMetadata(parsed), image: await decodeMediaImage(Buffer.from(await screenshot.arrayBuffer()), screenshot.type, screenshot.name) };
}
