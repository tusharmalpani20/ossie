import type { Draft } from './draft-types';
import type { CaptureGapNeighbor, CaptureGapReview } from './capture-gap-review';

/** Internal canonical geometry shared by choice pages and exact-gap review. */
export function captureGapGeometry(draft: Draft): { parent: CaptureGapReview['parent']; entries: CaptureGapNeighbor[] }[] {
  if (draft.kind === 'document') {
    const steps = draft.sections.flatMap(s => s.blocks).filter(b => b.type === 'step').map(b => b.id);
    return draft.sections.map((section, index) => ({ parent: { id: section.id, title: section.title, position: index + 1 },
      entries: section.blocks.map((block, at): CaptureGapNeighbor => ({ id: block.id, type: block.type,
        title: 'title' in block ? block.title : null, position: at + 1, ordinal: block.type === 'step' ? steps.indexOf(block.id) + 1 : null })) }));
  }
  const screens = draft.chapters.flatMap(c => c.screens).map(s => s.id);
  return draft.chapters.map((chapter, index) => ({ parent: { id: chapter.id, title: chapter.title, position: index + 1 },
    entries: chapter.screens.map((screen, at): CaptureGapNeighbor => ({ id: screen.id, type: 'screen', title: screen.title,
      position: at + 1, ordinal: screens.indexOf(screen.id) + 1 })) }));
}
