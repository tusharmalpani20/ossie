import sharp from "sharp";
import type { DocumentExportInput } from "./document-export-input";
import type { DocumentExportLimits } from "./document-export-limits";
import { DocumentExportLimitError } from "./document-export-limits";
import type { DocumentExportPdfOptions } from "@ossie/shared";

export function pdfPaper(pdf: DocumentExportPdfOptions) {
  const size = pdf.pageSize === "a4" ? { width: 210 / 25.4, height: 297 / 25.4 } : { width: 8.5, height: 11 };
  return pdf.orientation === "portrait" ? size : { width: size.height, height: size.width };
}

/** PDF decodes each unique image together in Chromium; fence their aggregate display pixels.
 * Preprocessing remains sequential and holds admission until each bounded native stage ends. */
export async function prepareDocumentPdfImages(input: DocumentExportInput, pdf: DocumentExportPdfOptions, limits: DocumentExportLimits, deadline: number, signal?: AbortSignal) {
  const assets: DocumentExportInput["assets"] = [];
  const paper = pdfPaper(pdf);
  const check = () => { signal?.throwIfAborted(); if (performance.now() >= deadline) throw new Error("PDF image preparation exceeded its time limit."); };
  const seconds = () => Math.max(1, Math.min(limits.renderTimeoutSeconds, Math.ceil((deadline - performance.now()) / 1000)));
  let displayBytes = 0, encodedBytes = 0, animated = false;
  for (const asset of input.assets) {
    check();
    const metadata = await sharp(asset.bytes, { page: 0, pages: 1, failOn: "warning", limitInputPixels: Math.floor(limits.maxRenderBytes / 4) }).timeout({ seconds: seconds() }).metadata();
    check();
    const rawHeight = metadata.pageHeight ?? metadata.height;
    const swapped = [5, 6, 7, 8].includes(metadata.orientation ?? 0);
    const width = swapped ? rawHeight : metadata.width, height = swapped ? metadata.width : rawHeight;
    if (!width || !height || width !== asset.width || height !== asset.height || (metadata.pages ?? 1) > limits.maxRenderFrames) throw new Error("The selected screenshot cannot be prepared for PDF.");
    const animation = (metadata.pages ?? 1) > 1;
    animated ||= animation || asset.mimeType === "image/gif";
    let prepared = asset;
    if (animation || pdf.imageQuality === "compact") {
      if (width * height * 4 * 4 > limits.maxRenderBytes) throw new DocumentExportLimitError();
      const pipeline = sharp(asset.bytes, { page: 0, pages: 1, failOn: "warning", limitInputPixels: Math.floor(limits.maxRenderBytes / 4) }).autoOrient().toColourspace("srgb").timeout({ seconds: seconds() });
      if (pdf.imageQuality === "compact") pipeline.resize({ width: Math.floor((paper.width - 1.1) * 150), height: Math.floor((paper.height - 1.1) * 150), fit: "inside", withoutEnlargement: true });
      try {
        const result = await (pdf.imageQuality === "compact" ? pipeline.webp({ quality: 85, effort: 4 }) : pipeline.png()).toBuffer({ resolveWithObject: true });
        check();
        prepared = { ...asset, width: result.info.width, height: result.info.height, mimeType: pdf.imageQuality === "compact" ? "image/webp" : "image/png", bytes: result.data };
      } finally { pipeline.destroy(); }
    }
    displayBytes += prepared.width * prepared.height * 4;
    encodedBytes += prepared.bytes.byteLength;
    if (!Number.isSafeInteger(displayBytes) || displayBytes > limits.maxRenderBytes || encodedBytes > limits.maxInputBytes || encodedBytes > limits.maxOutputBytes) throw new DocumentExportLimitError();
    assets.push(prepared);
  }
  return { input: { ...input, assets }, animated };
}
