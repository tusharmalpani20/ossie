import { demoPublicationReadiness, validateAppearanceChoice, type DemoDraft } from "@ossie/shared";
import { validatePublicDocumentPayload, type PublicDocumentPayload } from "./public-document-reader";
import { validateDemoPublicationDraft } from "./demo-publication-response";

export type PublicLinkPayload =
  | ({ kind: "document" } & PublicDocumentPayload)
  | { kind: "demo"; draft: DemoDraft; publicationTheme: PublicDocumentPayload["publicationTheme"]; publicationFontPair: PublicDocumentPayload["publicationFontPair"] };
export type PublicLinkView = { payload: PublicLinkPayload | null; loading: boolean; unavailable: boolean; error: string; verified: boolean };
export type PublicLinkTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type PublicLinkDeadline = (expire: () => void) => () => void;
export type PublicLinkReadPolicy = "public" | "private-demo-preview";
const privateDemoPreviewPath = /^\/api\/contents\/[0-7][0-9A-HJKMNP-TV-Z]{25}\/links\/[0-7][0-9A-HJKMNP-TV-Z]{25}\/demo-preview$/;
const failure = () => { throw new Error("The shared page response could not be confirmed."); };
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const defaultDeadline: PublicLinkDeadline = expire => { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); };

/** Neutral public metadata never includes private Link, publisher or member data. */
export function validatePublicLinkPayload(value: unknown): PublicLinkPayload {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return failure();
  const payload = value as Record<string, unknown>, keys = ["kind", "draft", "publicationTheme", "publicationFontPair"];
  if (Object.keys(payload).length !== keys.length || Object.keys(payload).some(key => !keys.includes(key))) return failure();
  const appearance = validateAppearanceChoice({ preset: payload.publicationTheme, fontPair: payload.publicationFontPair });
  if (!appearance) return failure();
  if (payload.kind === "document") {
    const document = validatePublicDocumentPayload({ draft: payload.draft, publicationTheme: payload.publicationTheme, publicationFontPair: payload.publicationFontPair });
    return { kind: "document", ...document };
  }
  if (payload.kind !== "demo") return failure();
  validateDemoPublicationDraft(payload.draft);
  if (!demoPublicationReadiness(payload.draft).ready || payload.draft.chapters.some(chapter => chapter.screens.some(screen => !('cardKind' in screen) && screen.crop !== undefined))) return failure();
  return { kind: "demo", draft: structuredClone(payload.draft), publicationTheme: appearance.preset, publicationFontPair: appearance.fontPair };
}

/** Abort settles even a transport or reader that ignores its signal. */
async function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return failure();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(new Error("The shared page request was closed."));
    signal.addEventListener("abort", cancel, { once: true });
  });
  try { return await Promise.race([pending, cancelled]); }
  finally { signal.removeEventListener("abort", cancel); }
}

async function receive(path: string, transport: PublicLinkTransport, signal: AbortSignal, policy: PublicLinkReadPolicy): Promise<PublicLinkPayload | null> {
  if (signal.aborted) return failure();
  const pending = transport(path, { credentials: policy === "private-demo-preview" ? "same-origin" : "omit", cache: "no-store", redirect: "error", signal });
  pending.then(response => { if (signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
  const response = await abortable(pending, signal);
  // An unavailable header is authoritative even when the error body stalls.
  if (response.status === 404 || policy === "private-demo-preview" && [401, 403, 410].includes(response.status)) {
    void response.body?.cancel().catch(() => {}); return null;
  }
  const reader = response.body?.getReader();
  try {
    if (!response.ok || response.redirected || response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return failure();
    const length = response.headers.get("Content-Length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)) return failure();
    if (!reader) return failure();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) return failure();
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const payload = validatePublicLinkPayload(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    if (policy === "private-demo-preview" && payload.kind !== "demo") return failure();
    return payload;
  } catch (error) {
    // Do not await cleanup: a broken stream can also ignore cancellation.
    void reader?.cancel().catch(() => {});
    throw error;
  } finally { reader?.releaseLock(); }
}

/** One fixed route owns one read. Production defaults omit credentials;
 * authenticated Demo previews require an explicit policy and exact route. */
export class PublicLinkReaderController {
  view: PublicLinkView = { payload: null, loading: false, unavailable: false, error: "", verified: false };
  private active = true;
  private queued = false;
  private request: Promise<void> | null = null;
  private abort: AbortController | null = null;
  private fingerprint: string | null = null;
  constructor(private path: string, private changed: () => void,
    private transport: PublicLinkTransport = (input, init) => globalThis.fetch(input, init),
    private deadline: PublicLinkDeadline = defaultDeadline,
    private policy: PublicLinkReadPolicy = "public") {
    if (!["public", "private-demo-preview"].includes(policy) ||
      policy === "private-demo-preview" && (typeof path !== "string" || !privateDemoPreviewPath.test(path))) failure();
  }

  refresh(required = false): Promise<void> {
    if (!this.active) return Promise.resolve();
    if (this.request) { if (required) this.queued = true; return this.request; }
    const abort = new AbortController(); this.abort = abort;
    this.view = { ...this.view, loading: true, error: "", verified: false };
    // Reserve the read before notifying: callbacks can synchronously refresh.
    const request = Promise.resolve().then(() => this.read(abort));
    this.request = request;
    void request.finally(() => {
      if (this.request !== request) return;
      this.request = null;
      if (this.abort === abort) this.abort = null;
      if (this.active && this.queued) { this.queued = false; void this.refresh(); }
    });
    this.changed();
    return request;
  }

  private async read(abort: AbortController): Promise<void> {
    if (!this.active || this.abort !== abort) return;
    let settled = false;
    const cancelDeadline = this.deadline(() => { if (!settled) abort.abort(); });
    try {
      const payload = await receive(this.path, this.transport, abort.signal, this.policy);
      if (!this.active || this.abort !== abort || abort.signal.aborted) return;
      if (!payload) this.view = { payload: null, loading: false, unavailable: true, error: "", verified: false };
      else {
        const digest = await abortable(crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload.draft))), abort.signal);
        const fingerprint = `${payload.kind}:${[...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("")}`;
        if (!this.active || this.abort !== abort || abort.signal.aborted) return;
        // A temporary deletion/unavailability clears display, not the route's
        // immutable target fence. Retain a digest rather than old private text.
        if (this.fingerprint !== null && this.fingerprint !== fingerprint) return failure();
        const previous = this.view.payload;
        if (previous?.kind === "demo" && payload.kind === "demo") payload.draft = previous.draft;
        else if (previous?.kind === "document" && payload.kind === "document") payload.draft = previous.draft;
        this.fingerprint = fingerprint;
        this.view = { payload, loading: false, unavailable: false, error: "", verified: true };
      }
    } catch {
      if (!this.active || this.abort !== abort) return;
      this.view = { ...this.view, loading: false, verified: false, error: "We could not confirm this shared page. Check your connection and retry." };
    } finally { settled = true; cancelDeadline(); }
    if (this.active && this.abort === abort) this.changed();
  }

  dispose(): void { this.active = false; this.queued = false; this.fingerprint = null; this.abort?.abort(); this.changed = () => {}; }
}
