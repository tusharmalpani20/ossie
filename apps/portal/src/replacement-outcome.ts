import {
  canonicalReplacementState,
  type DocumentReplacementStatus,
} from "@ossie/shared";
export async function replacementStateDigest(
  value: DocumentReplacementStatus,
  stepId: string,
): Promise<string | null> {
  const step = value.draft.sections
    ?.flatMap((section) => section.blocks)
    .find((block) => block.id === stepId);
  if (step?.type !== "step" || !step.assetId) return null;
  try {
    const encoded = new TextEncoder().encode(
      canonicalReplacementState({
        assetId: step.assetId,
        annotations: step.annotations,
        altText: step.altText,
        decorative: step.decorative === true,
        ...(step.crop ? { crop: step.crop } : {}),
      }),
    );
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return [...new Uint8Array(digest)]
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}
