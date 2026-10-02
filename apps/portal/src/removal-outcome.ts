import {
  canonicalRemovalState,
  type DocumentRemovalStatus,
} from "@ossie/shared";
export async function removalStateDigest(
  value: DocumentRemovalStatus,
  stepId: string,
): Promise<string | null> {
  const step = value.draft.sections
    ?.flatMap((section) => section.blocks)
    .find((block) => block.id === stepId);
  if (
    step?.type !== "step" ||
    step.assetId !== null ||
    step.annotations.length ||
    Object.hasOwn(step, "crop") ||
    Object.hasOwn(step, "decorative")
  )
    return null;
  try {
    const encoded = new TextEncoder().encode(
      canonicalRemovalState({
        assetId: step.assetId,
        annotations: [],
        altText: step.altText,
        decorative: false,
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
