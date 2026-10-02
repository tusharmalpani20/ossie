import {
  canonicalRemovalState,
  type DocumentRemovalStatus,
  type DocumentDraft,
  type DocumentRemovalState,
} from "@ossie/shared";
/** Null-image Steps keep hidden alt (including blank) but no presentation fields. */
export function removalStepState(draft: DocumentDraft, stepId: string): DocumentRemovalState {
  const step = draft.sections.flatMap(section => section.blocks).find(block => block.id === stepId);
  if (step?.type !== "step" || step.assetId !== null || step.annotations.length ||
    Object.hasOwn(step, "crop") || Object.hasOwn(step, "decorative"))
    throw new Error("The saved screenshot-less state could not be confirmed.");
  const value: DocumentRemovalState = { assetId: null, annotations: [], altText: step.altText, decorative: false };
  canonicalRemovalState(value);
  return value;
}
export async function removalStateDigest(
  value: DocumentRemovalStatus,
  stepId: string,
): Promise<string | null> {
  try {
    const encoded = new TextEncoder().encode(
      canonicalRemovalState(removalStepState(value.draft, stepId)),
    );
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return [...new Uint8Array(digest)]
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}
