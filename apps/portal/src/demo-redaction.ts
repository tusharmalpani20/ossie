import type { MediaAsset } from "./media-types";

/** Only replace the exact original the author marked. Crops and overlays use its coordinates. */
export function matchesDemoRedaction(
  source: Pick<MediaAsset, "projectId" | "id" | "width" | "height">,
  copy: MediaAsset,
) {
  return copy.id !== source.id && copy.sourceType === "derivative" && copy.sourceAssetId === source.id &&
    copy.projectId === source.projectId && copy.width === source.width && copy.height === source.height &&
    (copy.mimeType === "image/png" || copy.mimeType === "image/webp");
}
