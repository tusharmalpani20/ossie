import { canonicalDocumentExportProposal, DOCUMENT_EXPORT_MAX_RESPONSE_BYTES, documentExportThemes, appearanceFontPairIds, validateDocumentExportProposal, validateDocumentPublicationOperation,
  type AppearanceFontPairId, type DocumentExportProposal, type DocumentExportSource, type DocumentExportTheme, type DocumentPublication } from '@ossie/shared';
export type DocumentExportReview = { content: { id: string; projectId: string; title: string }; draft: { source: Extract<DocumentExportSource, { kind: 'draft' }>; title: string; savedAt: string }; publication: DocumentPublication | null; publicationTheme: DocumentExportTheme; publicationFontPair: AppearanceFontPairId; canExportDraft: boolean };
export type DocumentExportArtifact = { bytes: Uint8Array; filename: string; requestId: string; proposal: DocumentExportProposal };
export type DocumentExportView = { review: DocumentExportReview | null; reviewLoading: boolean; phase: 'idle' | 'preparing' | 'ready' | 'error' | 'checking-download'; artifact: DocumentExportArtifact | null; error: string };
type Transport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
const invalid = () => { throw new Error('The export response could not be confirmed. Refresh the source review and try again.'); };
function exact(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
function title(value: unknown): string { if (typeof value !== 'string' || value.length > 255 || value.includes('\0')) return invalid(); return value; }
function validatedReview(value: unknown, contentId: string, projectId: string): DocumentExportReview {
  const r = exact(value, ['content', 'draft', 'publication', 'publicationTheme', 'publicationFontPair', 'canExportDraft']);
  const c = exact(r.content, ['id', 'projectId', 'title']), d = exact(r.draft, ['source', 'title', 'savedAt']);
  if (c.id !== contentId || c.projectId !== projectId || !documentExportThemes.includes(r.publicationTheme as DocumentExportTheme)
    || !appearanceFontPairIds.includes(r.publicationFontPair as AppearanceFontPairId) || typeof r.canExportDraft !== 'boolean') return invalid();
  const source = validateDocumentExportProposal({ source: d.source, format: 'html', publicationTheme: r.publicationTheme, publicationFontPair: r.publicationFontPair,
    options: { includeContents: true, includeSourceLinks: true, includeCaptions: true, themeColors: true } })?.source;
  if (!source || source.kind !== 'draft' || title(c.title) !== title(d.title) || typeof d.savedAt !== 'string' || !Number.isFinite(Date.parse(d.savedAt)) || new Date(d.savedAt).toISOString() !== d.savedAt) return invalid();
  const publication = r.publication === null ? null : validateDocumentPublicationOperation({ operationId: '00000000-0000-4000-8000-000000000000', publication: r.publication }).publication;
  if (publication && (publication.contentId !== contentId || publication.projectId !== projectId)) return invalid();
  return { content: { id: contentId, projectId, title: c.title as string }, draft: { source, title: d.title as string, savedAt: d.savedAt }, publication,
    publicationTheme: r.publicationTheme as DocumentExportTheme, publicationFontPair: r.publicationFontPair as AppearanceFontPairId, canExportDraft: r.canExportDraft };
}
async function hash(bytes: Uint8Array | string): Promise<string> {
  const input = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', input as BufferSource))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
class HttpFailure extends Error { constructor(public status: number, message: string) { super(message); } }
async function body(response: Response, maximum: number, current: () => boolean): Promise<Uint8Array> {
  if (!response.body) return invalid();
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (!current()) throw new Error('Export cancelled.');
      if (part.done) break;
      length += part.value.byteLength;
      if (length > maximum) throw new Error('The export exceeds the supported download size.');
      chunks.push(part.value);
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  finally { reader.releaseLock(); }
  const result = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

/** Read-only preparation owns bytes; only the UI's explicit Download can deliver them. */
export class DocumentExportController {
  view: DocumentExportView = { review: null, reviewLoading: false, phase: 'idle', artifact: null, error: '' };
  private active = true; private readable = true; private busy = false; private verified = false;
  private sequence = 0; private abort: AbortController | null = null;
  constructor(private contentId: string, private projectId: string, private changed: () => void, private accessLost: () => void,
    private transport: Transport = (input, init) => globalThis.fetch(input, init)) {}
  private path() { return `/api/contents/${encodeURIComponent(this.contentId)}/exports`; }
  private current(sequence: number) { return this.active && this.readable && sequence === this.sequence; }
  private begin() { this.busy = true; this.abort = new AbortController(); return ++this.sequence; }
  private finish(sequence: number) { if (this.current(sequence)) { this.busy = false; this.abort = null; this.view.reviewLoading = false; this.changed(); } }
  private deny() {
    if (!this.active || !this.readable) return;
    this.readable = false; this.verified = false; this.sequence++; this.abort?.abort(); this.abort = null; this.busy = false;
    this.view = { review: null, artifact: null, reviewLoading: false, phase: 'error', error: 'This Document is unavailable.' };
    this.changed(); this.accessLost();
  }
  private async responseError(response: Response, sequence: number): Promise<never> {
    let message = 'The export request failed. Refresh the source review and try again.';
    try {
      const bytes = await body(response, 16384, () => this.current(sequence));
      const data = JSON.parse(new TextDecoder().decode(bytes)) as { error?: unknown };
      if (typeof data?.error === 'string' && data.error.length <= 2000) message = data.error;
    } catch { /* HTTP status remains authoritative when a body is absent or malformed. */ }
    throw new HttpFailure(response.status, message);
  }
  private async review(sequence: number): Promise<DocumentExportReview> {
    const response = await this.transport(`${this.path()}/review`, { credentials: 'same-origin', cache: 'no-store', signal: this.abort!.signal });
    if (!this.current(sequence)) { void response.body?.cancel().catch(() => {}); throw new Error('Export cancelled.'); }
    if (!response.ok) return this.responseError(response, sequence);
    const bytes = await body(response, 128 * 1024, () => this.current(sequence));
    const next = validatedReview(JSON.parse(new TextDecoder().decode(bytes)), this.contentId, this.projectId);
    if (!this.current(sequence)) throw new Error('Export cancelled.');
    this.view.review = next; this.verified = true;
    return next;
  }
  async loadReview(): Promise<DocumentExportReview | null> {
    if (!this.active || !this.readable || this.busy) return null;
    const sequence = this.begin(); this.view.reviewLoading = true; this.view.error = ''; this.changed();
    try {
      const review = await this.review(sequence);
      if (!this.current(sequence)) return null;
      this.view.phase = this.view.artifact ? 'ready' : 'idle'; return review;
    } catch (error) {
      if (!this.current(sequence)) return null;
      this.verified = false;
      if (error instanceof HttpFailure && [401, 404].includes(error.status)) this.deny();
      else { this.view.error = error instanceof Error ? error.message : 'The source review could not be confirmed.'; this.view.phase = 'error'; }
      return null;
    } finally { this.finish(sequence); if (!this.current(sequence)) return null; }
  }
  async prepare(proposal: DocumentExportProposal): Promise<DocumentExportArtifact | null> {
    if (!this.active || !this.readable || this.busy || !this.verified || !this.view.review) return null;
    let frozen: DocumentExportProposal, canonical: string;
    try {
      canonical = canonicalDocumentExportProposal(proposal); frozen = JSON.parse(canonical) as DocumentExportProposal;
      const r = this.view.review;
      if (frozen.publicationTheme !== r.publicationTheme || frozen.publicationFontPair !== r.publicationFontPair
        || frozen.source.kind === 'draft' && (!r.canExportDraft || JSON.stringify(frozen.source) !== JSON.stringify(r.draft.source))) return invalid();
      Object.freeze(frozen.source); Object.freeze(frozen.options); if (frozen.format === 'pdf') Object.freeze(frozen.pdf); Object.freeze(frozen);
    } catch { this.view.error = 'Review the selected source and current publication appearance before preparing this export.'; this.view.phase = 'error'; this.changed(); return null; }
    // Freeze identity and acquire the local gate before any observer can reenter.
    const requestId = crypto.randomUUID(), sequence = this.begin();
    this.view.artifact = null; this.view.error = ''; this.view.phase = 'preparing'; this.changed();
    let received: Response | null = null;
    try {
      const proposalDigest = await hash(canonical);
      if (!this.current(sequence)) return null;
      const response = await this.transport(`${this.path()}/${requestId}`, { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: canonical, signal: this.abort!.signal });
      received = response;
      if (!this.current(sequence)) return null;
      if (!response.ok) return await this.responseError(response, sequence);
      const filename = response.headers.get('X-Ossie-Export-Filename'), declared = response.headers.get('Content-Length');
      const extension = frozen.format === 'pdf' ? 'pdf' : 'zip', mime = frozen.format === 'pdf' ? 'application/pdf' : 'application/zip';
      if (response.headers.get('Content-Type') !== mime || response.headers.get('X-Ossie-Export-Request') !== requestId ||
        response.headers.get('X-Ossie-Export-Proposal') !== proposalDigest || !filename || filename.length >= 100 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*\.(zip|pdf)$/.test(filename) || !filename.endsWith(`-${frozen.format}.${extension}`) ||
        frozen.source.kind === 'draft' && !filename.endsWith(`-unpublished-draft-${frozen.format}.${extension}`) ||
        !declared || !/^[1-9][0-9]*$/.test(declared) || !Number.isSafeInteger(Number(declared)) || Number(declared) > DOCUMENT_EXPORT_MAX_RESPONSE_BYTES) return invalid();
      const expectedDigest = response.headers.get('X-Ossie-Export-Sha256');
      if (!expectedDigest || !/^[0-9a-f]{64}$/.test(expectedDigest)) return invalid();
      const bytes = await body(response, Math.min(Number(declared), DOCUMENT_EXPORT_MAX_RESPONSE_BYTES), () => this.current(sequence));
      const signature = frozen.format === 'pdf' ? [0x25, 0x50, 0x44, 0x46, 0x2d] : [0x50, 0x4b, 3, 4];
      if (bytes.byteLength !== Number(declared) || bytes.length < signature.length || signature.some((byte, index) => bytes[index] !== byte) || await hash(bytes) !== expectedDigest) return invalid();
      if (!this.current(sequence)) return null;
      const artifact = { bytes, filename, requestId, proposal: frozen }; this.view.artifact = artifact; this.view.phase = 'ready'; return artifact;
    } catch (error) {
      if (!this.current(sequence)) return null;
      this.verified = false;
      if (error instanceof HttpFailure && error.status === 401) this.deny();
      else {
        if (error instanceof HttpFailure && error.status === 404) {
          // Missing selected Publication is distinct from missing private authority.
          try { await this.review(sequence); } catch (reviewError) {
            if (!this.current(sequence)) return null;
            if (reviewError instanceof HttpFailure && [401, 404].includes(reviewError.status)) { this.deny(); return null; }
          }
        }
        if (!this.current(sequence)) return null;
        this.verified = false; this.view.error = error instanceof Error ? error.message : 'The export could not be prepared.'; this.view.phase = 'error';
      }
      return null;
    } finally {
      // Invalid metadata must not leave a potentially large attachment unread.
      if (received?.body && !received.body.locked) void received.body.cancel().catch(() => {});
      this.finish(sequence); if (!this.current(sequence)) return null;
    }
  }
  async authorizeDownload(): Promise<DocumentExportArtifact | null> {
    if (!this.active || !this.readable || this.busy || !this.view.artifact) return null;
    const artifact = this.view.artifact, sequence = this.begin(); this.view.phase = 'checking-download'; this.view.error = ''; this.changed();
    try {
      // This authorizes existing bytes; newer Drafts/themes do not retarget them.
      const review = await this.review(sequence);
      if (!this.current(sequence) || this.view.artifact !== artifact) return null;
      if (artifact.proposal.source.kind === 'draft' && !review.canExportDraft) {
        this.view.phase = 'error'; this.view.error = 'Draft export requires current Project edit access. This saved output cannot be downloaded with your current permission.'; return null;
      }
      this.view.phase = 'ready'; return artifact;
    } catch (error) {
      if (!this.current(sequence)) return null;
      if (error instanceof HttpFailure && [401, 404].includes(error.status)) this.deny();
      else { this.view.phase = 'error'; this.view.error = error instanceof Error ? error.message : 'Download authority could not be confirmed. Retry.'; }
      return null;
    } finally { this.finish(sequence); if (!this.current(sequence)) return null; }
  }
  /** Hidden tabs retire requests and authority, while retaining already verified output bytes. */
  pause() {
    if (!this.active || !this.readable) return;
    this.sequence++; this.abort?.abort(); this.abort = null; this.busy = false; this.verified = false;
    this.view = { ...this.view, reviewLoading: false, phase: this.view.artifact ? 'ready' : 'idle', error: '' };
    this.changed();
  }
  cancel() {
    if (!this.active) return;
    this.sequence++; this.abort?.abort(); this.abort = null; this.busy = false;
    this.view = { ...this.view, artifact: null, reviewLoading: false, phase: 'idle', error: '' }; this.changed();
  }
  dispose() { this.active = false; this.sequence++; this.abort?.abort(); this.abort = null; this.busy = false; this.verified = false; this.view.artifact = null; this.view.review = null; this.changed = () => {}; this.accessLost = () => {}; }
}
