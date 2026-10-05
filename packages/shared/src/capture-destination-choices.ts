import { decodeDraft } from './draft';
import { draftId, invalidDraft } from './draft-validation';
import type { DraftKind } from './draft-types';
import type { CaptureDestinationContent } from './capture-destination-collection';
import type { CaptureGapNeighbor } from './capture-gap-review';
import { DocumentMoveConflict } from './document-ordering';
import { exact, id, position, title, neighbor } from './capture-review-fields';
import { captureGapGeometry } from './capture-gap-geometry';

export type CaptureTarget = { contentId: string; kind: DraftKind; expectedGeneration: number; expectedRevision: number };
export type CaptureParent = { id: string; title: string; position: number };
export type CaptureParentChoice = CaptureParent & { entryCount: number };
export type CaptureParents = { items: CaptureParentChoice[]; total: number; page: number; pageSize: 25 };
export type CaptureEntries = { parent: CaptureParent; previous: CaptureGapNeighbor | null; items: CaptureGapNeighbor[]; total: number; page: number; pageSize: 25 };
export type CaptureParentPage = CaptureParents & { content: CaptureDestinationContent };
export type CaptureEntryPage = CaptureEntries & { content: CaptureDestinationContent };
export type CaptureChoiceScope = { projectId: string; target: CaptureTarget; page: number };
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 200;
function requestedPage(value: unknown): number {
  if (!position(value, 1000000)) return invalidDraft();
  return value;
}
export function validateCaptureTarget(value: unknown): CaptureTarget {
  const row = exact(value, ['contentId', 'kind', 'expectedGeneration', 'expectedRevision']);
  if (!row || !id(row.contentId) || (row.kind !== 'document' && row.kind !== 'demo')
    || !position(row.expectedGeneration, 1000000000) || !position(row.expectedRevision, 1000000000)) return invalidDraft();
  return { contentId: row.contentId, kind: row.kind, expectedGeneration: row.expectedGeneration, expectedRevision: row.expectedRevision };
}
function nativeParents(state: Uint8Array, kind: DraftKind) {
  const draft = decodeDraft(state);
  if (draft.kind !== kind) return invalidDraft();
  return captureGapGeometry(draft);
}
const effectivePage = (page: number, total: number) => Math.min(page, Math.max(1, Math.ceil(total / 25)));
/** Native geometry only; no current Content authority or insertion capacity is implied. */
export function describeCaptureParents(state: Uint8Array, kind: DraftKind, page: number): CaptureParents {
  requestedPage(page);
  const parents = nativeParents(state, kind), current = effectivePage(page, parents.length);
  return { items: parents.slice((current - 1) * 25, current * 25).map(p => ({ ...p.parent, entryCount: p.entries.length })),
    total: parents.length, page: current, pageSize: 25 };
}
export function describeCaptureEntries(state: Uint8Array, kind: DraftKind, parentId: string, page: number): CaptureEntries {
  draftId(parentId); requestedPage(page);
  const selected = nativeParents(state, kind).find(p => p.parent.id === parentId);
  if (!selected) throw new DocumentMoveConflict('The destination parent is no longer available. Review the current Draft.');
  const total = selected.entries.length, current = effectivePage(page, total), offset = (current - 1) * 25;
  return { parent: selected.parent, previous: selected.entries[offset - 1] ?? null,
    items: selected.entries.slice(offset, offset + 25), total, page: current, pageSize: 25 };
}
function content(value: unknown, scope: CaptureChoiceScope): CaptureDestinationContent | null {
  if (!scope || !id(scope.projectId)) return null;
  let target: CaptureTarget;
  try { target = validateCaptureTarget(scope.target); requestedPage(scope.page); } catch { return null; }
  const row = exact(value, ['id', 'projectId', 'kind', 'title', 'generation', 'revision']);
  if (!row || row.id !== target.contentId || row.projectId !== scope.projectId || row.kind !== target.kind
    || row.generation !== target.expectedGeneration || row.revision !== target.expectedRevision || !title(row.title, 255)) return null;
  return { id: target.contentId, projectId: scope.projectId, kind: target.kind, title: row.title,
    generation: target.expectedGeneration, revision: target.expectedRevision };
}
function pageFields(row: Record<string, unknown>, requested: number, minimum: number) {
  return count(row.total) && row.total >= minimum && row.pageSize === 25
    && row.page === effectivePage(requested, row.total) && Array.isArray(row.items)
    && row.items.length === Math.min(25, Math.max(0, row.total - (Number(row.page) - 1) * 25));
}
function parent(value: unknown): CaptureParent | null {
  const row = exact(value, ['id', 'title', 'position']);
  return row && id(row.id) && title(row.title, 255) && position(row.position)
    ? { id: row.id, title: row.title, position: row.position } : null;
}
export function validateCaptureParentPage(value: unknown, scope: CaptureChoiceScope): CaptureParentPage | null {
  const row = exact(value, ['content', 'items', 'total', 'page', 'pageSize']);
  const bound = row && content(row.content, scope);
  if (!row || !bound || !pageFields(row, scope.page, 1)) return null;
  const items: CaptureParentChoice[] = [], seen = new Set<string>();
  for (const value of row.items as unknown[]) {
    const item = exact(value, ['id', 'title', 'position', 'entryCount']);
    const offset = (Number(row.page) - 1) * 25 + items.length;
    if (!item || !id(item.id) || seen.has(item.id) || !title(item.title, 255)
      || item.position !== offset + 1 || !count(item.entryCount)) return null;
    seen.add(item.id); items.push({ id: item.id, title: item.title, position: offset + 1, entryCount: item.entryCount });
  }
  if (items.reduce((sum, item) => sum + item.entryCount, 0) > 200) return null;
  return { content: bound, items, total: Number(row.total), page: Number(row.page), pageSize: 25 };
}
export function validateCaptureEntryPage(value: unknown, scope: CaptureChoiceScope & { parentId: string }): CaptureEntryPage | null {
  const row = exact(value, ['content', 'parent', 'previous', 'items', 'total', 'page', 'pageSize']);
  const bound = row && content(row.content, scope), selected = row && parent(row.parent);
  if (!row || !bound || !selected || !id(scope.parentId) || selected.id !== scope.parentId || !pageFields(row, scope.page, 0)) return null;
  const offset = (Number(row.page) - 1) * 25;
  const previous = neighbor(row.previous, bound.kind);
  if (previous === undefined || (offset === 0 ? previous !== null : previous === null || previous.position !== offset)) return null;
  const items: CaptureGapNeighbor[] = [], seen = new Set<string>(previous ? [previous.id] : []);
  let lastNumber = previous?.ordinal ?? null;
  for (const value of row.items as unknown[]) {
    const item = neighbor(value, bound.kind);
    if (!item || seen.has(item.id) || item.id === selected.id || item.position !== offset + items.length + 1
      || (lastNumber !== null && item.ordinal !== null && item.ordinal !== lastNumber + 1)) return null;
    seen.add(item.id); items.push(item);
    if (item.ordinal !== null) lastNumber = item.ordinal;
  }
  if (previous?.id === selected.id) return null;
  return { content: bound, parent: selected, previous, items, total: Number(row.total), page: Number(row.page), pageSize: 25 };
}
