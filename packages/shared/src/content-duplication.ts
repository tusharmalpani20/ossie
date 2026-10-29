export type ContentDuplicateKind = 'document' | 'demo';
export type ContentDuplicateProposal = {
  sourceContentId: string; kind: ContentDuplicateKind; generation: number; revision: number;
  sourceDigest: string; sourceTitle: string; title: string;
};
type ReviewSource = Omit<ContentDuplicateProposal, 'title' | 'kind'> & { projectId: string; mediaCount: number };
export type ContentDuplicateReview = ReviewSource & (
  { kind: 'document'; counts: { sections: number; blocks: number; steps: number } }
  | { kind: 'demo'; counts: { chapters: number; screens: number; guides: number; ctas?: number; highlights?: number } }
);
export type ContentDuplicateReceipt = {
  operationId: string; projectId: string;
  source: { id: string; kind: ContentDuplicateKind; title: string; generation: number; revision: number; digest: string };
  copy: { id: string; kind: ContentDuplicateKind; title: string; generation: 1; revision: 1 };
  historyId: string; auditEventId: string; createdAt: string;
};
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(key => typeof key === 'string' && keys.includes(key)) ? value as Record<string, unknown> : null;
}
function id(value: unknown): value is string { return typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value); }
function uuid(value: unknown): value is string { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value); }
function kind(value: unknown): value is ContentDuplicateKind { return value === 'document' || value === 'demo'; }
function version(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1; }
function count(value: unknown, maximum = 200): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maximum; }
function title(value: unknown): value is string { return typeof value === 'string' && value.length <= 255 && !!value.trim() && !value.includes('\0'); }
function digest(value: unknown): value is string { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }
function date(value: unknown): value is string { return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }

/** Saved labels are literal; only the newly created name uses creation trimming. */
export function validateContentDuplicateProposal(value: unknown): ContentDuplicateProposal | null {
  const proposal = exact(value, ['sourceContentId', 'kind', 'generation', 'revision', 'sourceDigest', 'sourceTitle', 'title']);
  if (!proposal || !id(proposal.sourceContentId) || !kind(proposal.kind) || !version(proposal.generation)
    || !version(proposal.revision) || !digest(proposal.sourceDigest) || !title(proposal.sourceTitle)
    || typeof proposal.title !== 'string' || !title(proposal.title.trim()) || proposal.title.includes('\0')) return null;
  return { sourceContentId: proposal.sourceContentId, kind: proposal.kind, generation: proposal.generation,
    revision: proposal.revision, sourceDigest: proposal.sourceDigest, sourceTitle: proposal.sourceTitle, title: proposal.title.trim() };
}
export function canonicalContentDuplicateProposal(value: unknown): string {
  const proposal = validateContentDuplicateProposal(value);
  if (!proposal) throw new TypeError('Invalid Content duplication proposal.');
  return JSON.stringify(proposal);
}

/** Counts describe visible content plus at most one distinct cover original.
 * They do not verify media or grant duplication authority. */
export function validateContentDuplicateReview(value: unknown): ContentDuplicateReview | null {
  const review = exact(value, ['projectId', 'sourceContentId', 'kind', 'generation', 'revision', 'sourceDigest', 'sourceTitle', 'counts', 'mediaCount']);
  if (!review || !id(review.projectId) || !id(review.sourceContentId) || !kind(review.kind) || !version(review.generation)
    || !version(review.revision) || !digest(review.sourceDigest) || !title(review.sourceTitle) || !count(review.mediaCount, 201)) return null;
  const common = { projectId: review.projectId, sourceContentId: review.sourceContentId, generation: review.generation,
    revision: review.revision, sourceDigest: review.sourceDigest, sourceTitle: review.sourceTitle, mediaCount: review.mediaCount };
  if (review.kind === 'document') {
    const counts = exact(review.counts, ['sections', 'blocks', 'steps']);
    if (!counts || !count(counts.sections) || counts.sections < 1 || !count(counts.blocks) || !count(counts.steps)
      || counts.steps > counts.blocks || review.mediaCount > counts.blocks + 1) return null;
    return { ...common, kind: 'document', counts: { sections: counts.sections, blocks: counts.blocks, steps: counts.steps } };
  }
  const counts = exact(review.counts, ['chapters','screens','guides','ctas','highlights'])
    ?? exact(review.counts, ['chapters','screens','guides','ctas'])
    ?? exact(review.counts, ['chapters','screens','guides','highlights'])
    ?? exact(review.counts, ['chapters','screens','guides']);
  if (!counts) return null;
  const ctas = Object.hasOwn(counts,'ctas') ? counts.ctas : 0;
  const highlights = Object.hasOwn(counts,'highlights') ? counts.highlights : 0;
  // Welcome and Finish cards (including their actions) need no original.
  // The server verifies actual referenced originals when copying.
  if (!count(ctas) || !count(highlights) || Object.hasOwn(counts,'ctas') && !ctas || Object.hasOwn(counts,'highlights') && !highlights ||
      !count(counts.chapters) || counts.chapters < 1 || !count(counts.screens) || !count(counts.guides) ||
      counts.guides + ctas + highlights > 200 ||
      counts.screens === 0 && (counts.guides + ctas + highlights !== 0) ||
      review.mediaCount > counts.screens + 1) return null;
  return { ...common, kind:'demo', counts:{chapters:counts.chapters,screens:counts.screens,guides:counts.guides,
    ...(ctas ? {ctas} : {}), ...(highlights ? {highlights} : {})} };
}

/** The immutable creation outcome stays separate from the copy's later editable state. */
export function validateContentDuplicateReceipt(value: unknown): ContentDuplicateReceipt | null {
  const receipt = exact(value, ['operationId', 'projectId', 'source', 'copy', 'historyId', 'auditEventId', 'createdAt']);
  if (!receipt || !uuid(receipt.operationId) || !id(receipt.projectId) || !id(receipt.historyId) || !id(receipt.auditEventId) || !date(receipt.createdAt)) return null;
  const source = exact(receipt.source, ['id', 'kind', 'title', 'generation', 'revision', 'digest']);
  const copy = exact(receipt.copy, ['id', 'kind', 'title', 'generation', 'revision']);
  if (!source || !copy || !id(source.id) || !kind(source.kind) || !title(source.title) || !version(source.generation)
    || !version(source.revision) || !digest(source.digest) || !id(copy.id) || copy.kind !== source.kind
    || !title(copy.title) || copy.title !== copy.title.trim() || copy.generation !== 1 || copy.revision !== 1
    || [source.id, receipt.historyId, receipt.auditEventId].includes(copy.id)) return null;
  return { operationId: receipt.operationId, projectId: receipt.projectId,
    source: { id: source.id, kind: source.kind, title: source.title, generation: source.generation, revision: source.revision, digest: source.digest },
    copy: { id: copy.id, kind: source.kind, title: copy.title, generation: 1, revision: 1 },
    historyId: receipt.historyId, auditEventId: receipt.auditEventId, createdAt: receipt.createdAt };
}
export function validateContentDuplicateReceiptForProposal(
  value: unknown, expected: { projectId: string; operationId: string; proposal: unknown },
): ContentDuplicateReceipt | null {
  const receipt = validateContentDuplicateReceipt(value), proposal = validateContentDuplicateProposal(expected?.proposal);
  if (!receipt || !proposal || !id(expected.projectId) || !uuid(expected.operationId) || receipt.projectId !== expected.projectId
    || receipt.operationId !== expected.operationId || receipt.source.id !== proposal.sourceContentId || receipt.source.kind !== proposal.kind
    || receipt.source.title !== proposal.sourceTitle || receipt.source.generation !== proposal.generation || receipt.source.revision !== proposal.revision
    || receipt.source.digest !== proposal.sourceDigest || receipt.copy.title !== proposal.title) return null;
  return receipt;
}
