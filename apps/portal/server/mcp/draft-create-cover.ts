import type { TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { ApiError } from "../core";
import { verifiedLibraryScreenshot } from "../document-screenshot";
import type { MediaStorage } from "../media-storage";
import type { LockedMcpAuthority } from "./authority";
import { readMcpDraftImage } from "./media-claim";

export async function resolveMcpDraftCover(
  tx: TransactionSQL, authority: LockedMcpAuthority, projectId: string,
  cover: ToolInput<"create_draft">["cover"], storage?: MediaStorage, secret?: string,
) {
  if (!cover) return null;
  if (!storage) throw new ApiError(503, "Original media verification is temporarily unavailable.");
  const claim = await readMcpDraftImage(tx, authority, projectId, cover.image, secret);
  if (claim.node.crop || (claim.kind === "document" && claim.node.annotations.length)) {
    throw new ApiError(422, "Choose a cover image without saved screenshot crop or annotations.");
  }
  const asset = await verifiedLibraryScreenshot(tx, storage, projectId, claim.assetId);
  return { assetId: asset.id, altText: cover.alt_text, ...(cover.decorative ? { decorative: true as const } : {}) };
}
