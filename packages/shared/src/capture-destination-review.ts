import { validateCaptureDestination, type CaptureDestination } from './capture-destination';
import type { CaptureDestinationContent } from './capture-destination-collection';
import type { CaptureGapNeighbor, CaptureGapReview } from './capture-gap-review';

export type CaptureDestinationReview = { content: CaptureDestinationContent; gap: CaptureGapReview };
export type CaptureDestinationReviewScope = {
  projectId: string;
  destination: Extract<CaptureDestination, { type: 'existing' }>;
};
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const position = (value: unknown, max = 200): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= max;
const title = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max && !value.includes('\0');
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const fields = Reflect.ownKeys(value);
  return fields.length === keys.length && fields.every(key => typeof key === 'string' && keys.includes(key)) ? value as Record<string, unknown> : null;
}
function neighbor(value: unknown, kind: 'document' | 'demo'): CaptureGapNeighbor | null | undefined {
  if (value === null) return null;
  const row = exact(value, ['id', 'type', 'title', 'position', 'ordinal']);
  if (!row || !id(row.id) || !position(row.position)) return undefined;
  const types = kind === 'demo' ? ['screen'] : ['step', 'text', 'tip', 'alert', 'header', 'divider', 'gif'];
  if (typeof row.type !== 'string' || !types.includes(row.type)) return undefined;
  const numbered = row.type === 'step' || row.type === 'screen';
  const titled = numbered || row.type === 'header';
  if (titled ? !title(row.title, 1000) : row.title !== null) return undefined;
  if (numbered ? !position(row.ordinal) : row.ordinal !== null) return undefined;
  return { id: row.id, type: row.type as CaptureGapNeighbor['type'], title: row.title as string | null,
    position: row.position, ordinal: row.ordinal as number | null };
}

/** Copies reviewed geometry only; fresh server authority and native source checks remain required. */
export function validateCaptureDestinationReview(value: unknown, expected: CaptureDestinationReviewScope): CaptureDestinationReview | null {
  if (!expected || !id(expected.projectId)) return null;
  let destination: CaptureDestination;
  try { destination = validateCaptureDestination(expected.destination); } catch { return null; }
  if (destination.type !== 'existing') return null;
  const row = exact(value, ['content', 'gap']);
  const content = row && exact(row.content, ['id', 'projectId', 'kind', 'title', 'generation', 'revision']);
  const gap = row && exact(row.gap, ['kind', 'parent', 'position', 'previous', 'next']);
  if (!content || !gap || content.id !== destination.contentId || content.projectId !== expected.projectId
    || content.kind !== destination.kind || content.generation !== destination.expectedGeneration
    || content.revision !== destination.expectedRevision || !title(content.title, 255)
    || gap.kind !== destination.kind || !position(gap.position, 201)) return null;
  const parent = exact(gap.parent, ['id', 'title', 'position']);
  if (!parent || !id(parent.id) || !title(parent.title, 255) || !position(parent.position)) return null;
  const previous = neighbor(gap.previous, destination.kind), next = neighbor(gap.next, destination.kind);
  if (previous === undefined || next === undefined) return null;
  const placement = destination.placement;
  const parentId = 'sectionId' in placement ? placement.sectionId : placement.chapterId;
  const previousId = 'previousBlockId' in placement ? placement.previousBlockId : placement.previousScreenId;
  const nextId = 'nextBlockId' in placement ? placement.nextBlockId : placement.nextScreenId;
  if (parent.id !== parentId || (previous?.id ?? null) !== previousId || (next?.id ?? null) !== nextId
    || (previous ? previous.position !== gap.position - 1 : gap.position !== 1)
    || (next && next.position !== gap.position) || previous?.id === parent.id || next?.id === parent.id
    || (previous?.ordinal !== null && previous?.ordinal !== undefined && next?.ordinal !== null
      && next?.ordinal !== undefined && next.ordinal !== previous.ordinal + 1)) return null;
  return { content: { id: destination.contentId, projectId: expected.projectId, kind: destination.kind,
    title: content.title, generation: destination.expectedGeneration, revision: destination.expectedRevision },
    gap: { kind: destination.kind, parent: { id: parent.id, title: parent.title, position: parent.position },
      position: gap.position, previous, next } };
}
