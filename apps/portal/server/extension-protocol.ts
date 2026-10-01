import { createHash, timingSafeEqual } from "node:crypto";
import type { TransactionSQL } from "bun";
import { ApiError } from "./core";

export const EXTENSION_CODE_SECONDS = 300;
export const EXTENSION_SESSION_DAYS = 30;
export const extensionOperationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const extensionDigest = (value: string) => createHash("sha256").update(value).digest("hex");
export const extensionChallenge = (value: string) => createHash("sha256").update(value).digest("base64url");
export function randomProof(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value) && Buffer.from(value, "base64url").toString("base64url") === value;
}
export function equalProof(left: string, right: string) {
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function candidateLock(tx: TransactionSQL, digest: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-credential:${digest}`},0))`;
}
export function extensionOrigin(request: Request, configured?: string) {
  const origin = configured || new URL(request.url).origin;
  const url = new URL(origin);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new ApiError(403, "Use HTTPS to connect to this Ossie instance.");
  return origin;
}
export function extensionHeaders(request: Request) {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  const origin = request.headers.get("origin");
  if (origin && /^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f-]{36})$/i.test(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }
  return headers;
}
export async function extensionBody(request: Request): Promise<Record<string, unknown>> {
  // Extension requests carry explicit proofs/bearers and never cookie authority.
  // Portal approvals use the stricter existing same-origin JSON parser instead.
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new ApiError(415, "Submit JSON data.");
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  if (reader) for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) { await reader.cancel(); throw new ApiError(413, "The submitted data is too large."); }
    chunks.push(value);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks, size).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch { throw new ApiError(400, "The submitted data is invalid."); }
}
