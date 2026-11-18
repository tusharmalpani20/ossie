import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import type { ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { documentExportThemes, type DocumentExportTheme } from "@ossie/shared";
import sharp, { type OutputInfo } from "sharp";
import { ApiError } from "../core";
import { documentExportAnnotationColors } from "../document-export-theme";
import { renderMarkdownScreenshot } from "../document-markdown-image";
import { readMediaFile, type MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { demoImageOverlay } from "./demo-image-preview";
import { readMcpContentSource } from "./content-source";
import { lockMcpRenderableImageClaim } from "./media-claim";
import { privateCitationUrl } from "./private-citations";
import type { McpResourceRequest } from "./transport";

type Input = ToolInput<"get_content_image">;
const maxSourceBytes = 25 * 1024 ** 2;
const maxImageBytes = 480 * 1024;
const maxDecodedBytes = 128 * 1024 ** 2;
let rendering = 0;
const unavailable = () => new ApiError(404, "This content image is unavailable.");

/** An image preview is a still. Decode only the first animation frame before applying native presentation. */
async function stillFrame(bytes: Buffer, mimeType: string, signal: AbortSignal) {
  if (mimeType !== "image/gif" && mimeType !== "image/webp") return undefined;
  // The renderer reserves nine four-byte buffers for one full-size frame.
  const first = sharp(bytes, { page: 0, pages: 1, failOn: "warning", limitInputPixels: Math.floor(maxDecodedBytes / 36) });
  try {
    if (((await first.metadata()).pages ?? 1) <= 1) return undefined;
    signal.throwIfAborted();
    return await first.autoOrient().png().timeout({ seconds: 12 }).toBuffer();
  } finally { first.destroy(); }
}

async function selectImage(tx: TransactionSQL, authority: LockedMcpAuthority, input: Input) {
  const snapshot = await readMcpContentSource(tx, authority, "get_content_image", input.source);
  const claim = await lockMcpRenderableImageClaim(tx, snapshot, input.node_id);
  const [asset] = await tx`SELECT original_key,mime_type,width,height,sha256,byte_size::float8 AS byte_size
    FROM media_assets WHERE id=${claim.assetId} AND project_id=${claim.projectId} FOR UPDATE`;
  if (!asset || !Number.isSafeInteger(asset.byte_size) || asset.byte_size < 1 || asset.byte_size > maxSourceBytes ||
    !/^[0-9a-f]{64}$/i.test(asset.sha256) || !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(asset.mime_type)) throw unavailable();
  if (claim.kind === "demo" && (claim.node.width !== asset.width || claim.node.height !== asset.height)) throw unavailable();
  const [appearance] = await tx`SELECT publication_theme FROM organizations WHERE id=${snapshot.content.organizationId}`;
  if (!appearance || !documentExportThemes.includes(appearance.publication_theme)) throw unavailable();
  const theme = appearance.publication_theme as DocumentExportTheme;
  return { claim, asset, theme };
}

export function contentImageBinding(db: SQL, storage: MediaStorage) {
  return bindTool<McpResourceRequest, "get_content_image">("get_content_image", {
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, authority) => selectImage(tx, authority, input));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) return false;
        throw error;
      }
    },
    async run(request, input, { signal }) {
      if (rendering >= 2) return { isError: true, content: [{ type: "text", text: "Image previews are busy. Try again." }] };
      rendering++;
      try {
        const { claim, asset, theme, bytes, allowReuse } = await withMcpAuthority(db, request, async (tx, authority) => {
          const image = await selectImage(tx, authority, input);
          const bytes = await readMediaFile(storage, image.asset.original_key, image.asset.byte_size);
          if (bytes.byteLength !== image.asset.byte_size ||
            createHash("sha256").update(bytes).digest("hex") !== image.asset.sha256.toLowerCase()) throw unavailable();
          return { ...image, bytes, allowReuse: effectiveMcpPolicy(authority).capabilities.includes("media:reuse") };
        });
        signal.throwIfAborted();
        const colors = await documentExportAnnotationColors(theme, true);
        const deadline = performance.now() + 12_000;
        const firstFrame = await stillFrame(bytes, asset.mime_type, signal);
        const rendered = await renderMarkdownScreenshot(
          { id: claim.assetId, mimeType: firstFrame ? "image/png" : asset.mime_type, bytes: firstFrame ?? bytes, width: asset.width, height: asset.height },
          { crop: claim.node.crop, annotations: claim.kind === "document" ? claim.node.annotations : [] },
          colors,
          maxSourceBytes,
          { decodedBytes: 0, frames: 0, deadline, limits: { maxDecodedBytes, maxFrames: 1, timeoutSeconds: 12 } },
          signal,
        );
        const scaler = sharp(rendered.bytes).resize({
          width: input.max_width ?? 1200, height: input.max_height ?? 900, fit: "inside", withoutEnlargement: true,
        }).png().timeout({ seconds: Math.max(1, Math.ceil((deadline - performance.now()) / 1000)) });
        let image: { data: Buffer; info: OutputInfo };
        try { image = await scaler.toBuffer({ resolveWithObject: true }); }
        finally { scaler.destroy(); }
        signal.throwIfAborted();
        const preview = input.view === "playback" && claim.kind === "demo"
          ? demoImageOverlay(claim.node, image.info, colors, input.active_overlay_id) : undefined;
        if (preview) {
          const composite = sharp(image.data).composite([{ input: preview.svg }]).png();
          try { image = await composite.toBuffer({ resolveWithObject: true }); }
          finally { composite.destroy(); }
        }
        if (performance.now() > deadline || image.data.byteLength > maxImageBytes) {
          throw new ApiError(422, "This image preview exceeds the response limit. Request smaller dimensions.");
        }
        request.guardOutput(async (tx, authority) => {
          const current = await selectImage(tx, authority, input);
          if (current.claim.assetId !== claim.assetId || current.asset.sha256 !== asset.sha256 || current.theme !== theme) throw unavailable();
        });
        const result = {
          source: input.source, node_id: input.node_id, image_format: "png",
          width: image.info.width, height: image.info.height, alt_text: claim.node.altText,
          ...(firstFrame && { animation_frame: "first" }),
          ...(preview && { view: "playback", renderer: "layout_preview", warnings: preview.warnings,
            reader_url: privateCitationUrl(request.origin, { projectId: claim.projectId, source: input.source, nodeId: input.node_id }).href }),
          ...(allowReuse && claim.kind !== "presentation" && { media_reuse: { source: input.source, node_id: input.node_id } }),
        };
        return { structuredContent: result, content: [
          { type: "text", text: JSON.stringify(result) },
          { type: "image", mimeType: "image/png", data: image.data.toString("base64") },
        ] };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "This static image preview is unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      } finally {
        rendering--;
      }
    },
  });
}
