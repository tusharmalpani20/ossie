import { validateCaptureDestination, type CaptureDestination } from './capture-destination';
import type { CaptureDestinationContent } from './capture-destination-collection';
import type { CaptureGapNeighbor, CaptureGapReview } from './capture-gap-review';

export type CaptureDestinationReview = { content: CaptureDestinationContent; gap: CaptureGapReview };
export type CaptureDestinationReviewScope = {
  projectId: string;
  destination: Extract<CaptureDestination, { type: 'existing' }>;
};
import { id, position, title, exact, neighbor } from './capture-review-fields';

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
