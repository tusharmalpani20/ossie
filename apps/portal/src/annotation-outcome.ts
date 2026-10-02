import {
  canonicalAnnotationBaseline,
  type DocumentAnnotationBaseline,
  DocumentAnnotationStatus,
} from "@ossie/shared";
/** A receipt proves the write happened, separately from whether its fields remain current. */
export function annotationOutcomeMatches(
  value: DocumentAnnotationBaseline,
  outcome: DocumentAnnotationStatus,
  stepId: string,
  generation: number,
): boolean {
  if (outcome.content.generation !== generation) return false;
  const step = outcome.draft.sections
    .flatMap((section) => section.blocks)
    .find((block) => block.id === stepId);
  if (step?.type !== "step") return false;
  try {
    return (
      canonicalAnnotationBaseline({
        annotations: step.annotations,
        ...(step.crop ? { crop: step.crop } : {}),
        altText: step.altText,
        decorative: step.decorative === true,
      }) === canonicalAnnotationBaseline(value)
    );
  } catch {
    return false;
  }
}
