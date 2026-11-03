import type { DocumentStep } from './draft-types';

/** Rendering fallback only: retained Drafts and immutable Publications stay unchanged. */
export function documentStepImageDescription(step: Pick<DocumentStep, 'title' | 'altText' | 'decorative'>): string {
  if (step.decorative) return '';
  return step.altText.trim() ? step.altText : step.title;
}
