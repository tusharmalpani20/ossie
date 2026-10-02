import {
  canonicalAnnotationBaseline,
  type DocumentAnnotationBaseline,
  type DocumentDraft,
} from "@ossie/shared";

export async function annotationDigest(value: DocumentAnnotationBaseline) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalAnnotationBaseline(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Validate actual saved fields without normalizing malformed optional flags. */
export function annotationStepBaseline(draft: DocumentDraft, stepId: string, assetId: string) {
  const step = draft.sections.flatMap(section => section.blocks).find(block => block.id === stepId);
  if (step?.type !== "step" || step.assetId !== assetId ||
    (Object.hasOwn(step, "decorative") && step.decorative !== true))
    throw new Error("The saved annotation state could not be confirmed.");
  const value: DocumentAnnotationBaseline = {
    annotations: step.annotations, altText: step.altText, decorative: step.decorative === true,
    ...(Object.hasOwn(step, "crop") ? { crop: step.crop } : {}),
  };
  canonicalAnnotationBaseline(value);
  return value;
}
