import { parsePublicLinkPath } from "@ossie/shared";
import { ApiError } from "./api";

export type PublicDemoImage = { id: string; mimeType: string; width: number; height: number };
export type PublicDemoImageTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type PublicDemoImageDeadline = (expire: () => void) => () => void;
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const mimes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const failure = () => { throw new ApiError("The shared screenshot could not be confirmed."); };
const deadline: PublicDemoImageDeadline = expire => { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); };

function assetPath(base: string, assetId: string): string {
  if (typeof base !== "string" || typeof assetId !== "string") return failure();
  const match = /^\/api\/public\/links\/([^/]+)\/([^/]+)\/([^/]+)\/media$/.exec(base);
  if (!match || !parsePublicLinkPath(`/${match[1]}/${match[2]}/share/${match[3]}`) || !id.test(assetId)) return failure();
  return `${base}/${assetId}`;
}
export function publicDemoImageUrl(base: string, assetId: string, mimeType: string, attempt: number): string {
  if (!mimes.includes(mimeType) || !Number.isSafeInteger(attempt) || attempt < 0) return failure();
  return `${assetPath(base, assetId)}/${mimeType === "image/gif" ? "thumbnail" : "original"}?readerRetry=${attempt}`;
}
function privatePreviewAssetPath(base: string, assetId: string): string {
  if (typeof base !== "string" || typeof assetId !== "string" || !id.test(assetId) ||
    !/^\/api\/contents\/[0-7][0-9A-HJKMNP-TV-Z]{25}\/links\/[0-7][0-9A-HJKMNP-TV-Z]{25}\/demo-preview\/media$/.test(base)) return failure();
  return `${base}/${assetId}`;
}
export function privateDemoPreviewImageUrl(base: string, assetId: string, mimeType: string, attempt: number): string {
  if (!mimes.includes(mimeType) || !Number.isSafeInteger(attempt) || attempt < 0) return failure();
  return `${privatePreviewAssetPath(base, assetId)}/${mimeType === "image/gif" ? "thumbnail" : "original"}?readerRetry=${attempt}`;
}
function exact(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) return failure();
  return value as Record<string, unknown>;
}
async function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return failure();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => { cancel = () => reject(new ApiError("The shared screenshot request was closed.")); signal.addEventListener("abort", cancel, { once: true }); });
  try { return await Promise.race([pending, cancelled]); }
  finally { signal.removeEventListener("abort", cancel); }
}

/** Reduced anonymous metadata is independent of the authenticated Project API. */
export async function readPublicDemoImage(base: string, screen: { assetId: string; width: number; height: number },
  options?: { signal?: AbortSignal }, transport?: PublicDemoImageTransport,
  schedule?: PublicDemoImageDeadline): Promise<PublicDemoImage> {
  return readImage(assetPath(base, screen.assetId), screen, "omit", options, transport, schedule);
}
/** Authenticated Link previews have a separate fixed route and credential policy. */
export async function readPrivateDemoPreviewImage(base: string, screen: { assetId: string; width: number; height: number },
  options?: { signal?: AbortSignal }, transport?: PublicDemoImageTransport,
  schedule?: PublicDemoImageDeadline): Promise<PublicDemoImage> {
  return readImage(privatePreviewAssetPath(base, screen.assetId), screen, "same-origin", options, transport, schedule);
}
async function readImage(path: string, screen: { assetId: string; width: number; height: number }, credentials: "omit" | "same-origin",
  options?: { signal?: AbortSignal }, transport: PublicDemoImageTransport = (input, init) => globalThis.fetch(input, init),
  schedule: PublicDemoImageDeadline = deadline): Promise<PublicDemoImage> {
  if ([screen.width, screen.height].some(value => !Number.isSafeInteger(value) || value < 1 || value > 32768)) return failure();
  const abort = new AbortController(), close = () => abort.abort();
  if (options?.signal?.aborted) return failure();
  options?.signal?.addEventListener("abort", close, { once: true });
  let settled = false;
  const cancelDeadline = schedule(() => { if (!settled) close(); });
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const pending = transport(path, { credentials, cache: "no-store", redirect: "error", signal: abort.signal });
    pending.then(response => { if (abort.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
    const response = await abortable(pending, abort.signal);
    if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new ApiError("The shared screenshot is unavailable.", response.status); }
    reader = response.body?.getReader();
    if (response.redirected || response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return failure();
    const length = response.headers.get("Content-Length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > 16384) || !reader) return failure();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) { const { done, value } = await abortable(reader.read(), abort.signal); if (done) break; size += value.byteLength; if (size > 16384) return failure(); chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const envelope = exact(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), ["asset"]);
    const asset = exact(envelope.asset, ["id", "mimeType", "width", "height"]);
    if (abort.signal.aborted || asset.id !== screen.assetId || asset.width !== screen.width || asset.height !== screen.height ||
      typeof asset.mimeType !== "string" || !mimes.includes(asset.mimeType)) return failure();
    return { id: screen.assetId, mimeType: asset.mimeType, width: screen.width, height: screen.height };
  } catch (error) {
    // A stalled stream can ignore cancellation too; it cannot keep this read pending.
    void reader?.cancel().catch(() => {});
    if (error instanceof ApiError) throw error;
    return failure();
  } finally { settled = true; cancelDeadline(); options?.signal?.removeEventListener("abort", close); reader?.releaseLock(); }
}
