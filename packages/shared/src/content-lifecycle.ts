export const CONTENT_RECOVERY_DAYS = 30;
// Delete retires this connection permanently, even if the same Draft is restored
// before an asynchronous access check finishes. Reopening creates a fresh client.
export const CONTENT_DELETED_CLOSE_CODE = 4004;
export type ContentLifecycleKind = 'document' | 'demo';
export type ContentLifecycleDependencies = { links: number; activeLinks: number; expiredLinks: number; revokedLinks: number; publications: number; historyVersions: number; referencedMedia: number };
export type ContentLifecycleContent = { id: string; organizationId: string; projectId: string; kind: ContentLifecycleKind; title: string; generation: number; revision: number; lifecycleRevision: number; deletedAt: string | null; recoveryDeadline: string | null };
export type ContentLifecycleReview = { content: ContentLifecycleContent; asOf: string; canRestore: boolean; dependencies: ContentLifecycleDependencies };
export type ContentLifecycleSummary = { content: ContentLifecycleContent; canRestore: boolean };
export type ContentRestoreProposal = { kind: ContentLifecycleKind; expectedGeneration: number; expectedRevision: number; expectedLifecycleRevision: number };
export type ContentDeleteProposal = ContentRestoreProposal & { confirmationTitle: string; dependencies: ContentLifecycleDependencies };
const proposalKeys = ['kind','expectedGeneration','expectedRevision','expectedLifecycleRevision'];
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const result = value as Record<string, unknown>;
  const fields = Reflect.ownKeys(result);
  return fields.length === keys.length && fields.every(key => typeof key === 'string' && keys.includes(key)) ? result : null;
}
function id(value: unknown): value is string { return typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value); }
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function positive(value: unknown): value is number { return count(value) && value >= 1; }
function kind(value: unknown): value is ContentLifecycleKind { return value === 'document' || value === 'demo'; }
function title(value: unknown): value is string { return typeof value === 'string' && value.length <= 255 && !!value.trim() && !value.includes('\0'); }
function date(value: unknown): value is string { return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }
function dependencies(value: unknown): ContentLifecycleDependencies | null {
  const row = exact(value, ['links','activeLinks','expiredLinks','revokedLinks','publications','historyVersions','referencedMedia']);
  if (!row || !count(row.links) || !count(row.activeLinks) || !count(row.expiredLinks) || !count(row.revokedLinks) || !count(row.publications) || !positive(row.historyVersions) || !count(row.referencedMedia)) return null;
  const sum = row.activeLinks + row.expiredLinks + row.revokedLinks;
  if (!Number.isSafeInteger(sum) || sum !== row.links) return null;
  return { links: row.links, activeLinks: row.activeLinks, expiredLinks: row.expiredLinks, revokedLinks: row.revokedLinks, publications: row.publications, historyVersions: row.historyVersions, referencedMedia: row.referencedMedia };
}
/** A state hint at one instant, without dependency counts or a grant of authority. */
export function validateContentLifecycleSummary(value: unknown, asOf: string): ContentLifecycleSummary | null {
  const review = exact(value, ['content','canRestore']);
  if (!review || !date(asOf) || typeof review.canRestore !== 'boolean') return null;
  const content = exact(review.content, ['id','organizationId','projectId','kind','title','generation','revision','lifecycleRevision','deletedAt','recoveryDeadline']);
  if (!content || !id(content.id) || !id(content.organizationId) || !id(content.projectId) || !kind(content.kind) || !title(content.title) || !positive(content.generation) || !positive(content.revision) || !positive(content.lifecycleRevision)) return null;
  const active = content.deletedAt === null && content.recoveryDeadline === null;
  if (active) { if (review.canRestore) return null; }
  else {
    if (!date(content.deletedAt) || !date(content.recoveryDeadline) || Date.parse(content.deletedAt) > Date.parse(asOf) || Date.parse(content.recoveryDeadline) !== Date.parse(content.deletedAt) + CONTENT_RECOVERY_DAYS * 86400000 || review.canRestore !== (Date.parse(content.recoveryDeadline) > Date.parse(asOf))) return null;
  }
  return { content: { id: content.id, organizationId: content.organizationId, projectId: content.projectId, kind: content.kind, title: content.title, generation: content.generation, revision: content.revision, lifecycleRevision: content.lifecycleRevision, deletedAt: content.deletedAt as string | null, recoveryDeadline: content.recoveryDeadline as string | null }, canRestore: review.canRestore };
}
/** Review metadata describes lifecycle state; it does not verify Draft bytes or grant authority. */
export function validateContentLifecycleReview(value: unknown): ContentLifecycleReview | null {
  const review = exact(value, ['content','asOf','canRestore','dependencies']);
  if (!review || !date(review.asOf)) return null;
  const summary = validateContentLifecycleSummary({ content: review.content, canRestore: review.canRestore }, review.asOf);
  const counts = dependencies(review.dependencies);
  return summary && counts ? { ...summary, asOf: review.asOf, dependencies: counts } : null;
}
function proposal(row: Record<string, unknown>): ContentRestoreProposal | null {
  if (!kind(row.kind) || !positive(row.expectedGeneration) || !positive(row.expectedRevision) || !positive(row.expectedLifecycleRevision)) return null;
  return { kind: row.kind, expectedGeneration: row.expectedGeneration, expectedRevision: row.expectedRevision, expectedLifecycleRevision: row.expectedLifecycleRevision };
}
export function validateContentRestoreProposal(value: unknown): ContentRestoreProposal | null {
  const row = exact(value, proposalKeys);
  return row ? proposal(row) : null;
}
/** Preserve the raw title: the server compares it with the freshly reviewed current title. */
export function validateContentDeleteProposal(value: unknown): ContentDeleteProposal | null {
  const row = exact(value, [...proposalKeys,'confirmationTitle','dependencies']);
  if (!row || !title(row.confirmationTitle)) return null;
  const source = proposal(row), counts = dependencies(row.dependencies);
  return source && counts ? { ...source, confirmationTitle: row.confirmationTitle, dependencies: counts } : null;
}
