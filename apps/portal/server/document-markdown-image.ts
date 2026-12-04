import sharp, { type Sharp } from "sharp";
import { documentCropProjection, displayedDocumentArrow, type DocumentStep } from "@ossie/shared";
import { inspectRedactionSource, orientFrames, type RedactionLimits } from "./media-redaction";
import { DocumentExportLimitError } from "./document-export-limits";
import type { DocumentExportInput } from "./document-export-input";
import type { documentExportAnnotationColors } from "./document-export-theme";

type Colors = Awaited<ReturnType<typeof documentExportAnnotationColors>>;
type ScreenshotPresentation = Pick<DocumentStep, "crop" | "annotations">;
export type MarkdownImageBudget = {
  decodedBytes: number;
  frames: number;
  deadline: number;
  limits: RedactionLimits;
};

function check(budget: MarkdownImageBudget, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (performance.now() >= budget.deadline) throw new Error("This Document exceeded the image rendering time limit.");
}

/** Sharp allocates a complete native output before emitting it. Pixel/encoding work is
 * fenced separately; admission remains held until that native stage actually finishes.
 * Cancellation stops later stages and discards output, rather than orphaning native jobs. */
async function imageBytes(pipeline: Sharp, maxBytes: number, budget: MarkdownImageBudget, signal?: AbortSignal): Promise<Buffer> {
  check(budget, signal);
  pipeline.timeout({ seconds: Math.max(1, Math.ceil((budget.deadline - performance.now()) / 1000)) });
  try {
    const bytes = await pipeline.toBuffer();
    check(budget, signal);
    if (bytes.length > maxBytes) throw new DocumentExportLimitError();
    return bytes;
  } finally {
    pipeline.destroy();
  }
}

/** SVG is generated from numeric geometry and vetted theme tokens, never author markup. */
function overlay(step: ScreenshotPresentation, width: number, height: number, colors: Colors, originalPng?: Buffer) {
  const blur = step.annotations.some(mark => mark.type === "blur");
  const defs = blur ? [
    '<defs>',
    `<image id="source" width="${width}" height="${height}" href="data:image/png;base64,${originalPng!.toString("base64")}"/>`,
    `<filter id="blur" filterUnits="userSpaceOnUse" x="${-width * .024}" y="${-width * .024}" width="${width * 1.048}" height="${height + width * .048}">`,
    `<feGaussianBlur stdDeviation="${width * .008} ${width * .008}" edgeMode="duplicate"/></filter>`,
    ...step.annotations.map((mark, index) => mark.type === "blur" ? `<clipPath id="clip-${index}" clipPathUnits="userSpaceOnUse"><rect x="${mark.x * width}" y="${mark.y * height}" width="${mark.width * width}" height="${mark.height * height}"/></clipPath>` : ""),
    '</defs>',
  ].join("") : "";
  const marks = step.annotations.map((mark, index) => {
    if (mark.type === "blur") return `<g clip-path="url(#clip-${index})"><use href="#source" filter="url(#blur)"/></g>`;
    const color = mark.color === "primary" ? colors.main : mark.color === "highlight" ? colors.highlight : undefined;
    if (mark.type === "arrow") {
      const points = displayedDocumentArrow(mark, { width, height });
      const stroke = color ?? colors.foreground;
      return `<line x1="${points.start.x}" y1="${points.start.y}" x2="${points.end.x}" y2="${points.end.y}" stroke="${stroke}" stroke-width="2.5"/><polygon points="${points.head.map(point => `${point.x},${point.y}`).join(" ")}" fill="${stroke}"/>`;
    }
    const fill = mark.type === "highlight" ? color ?? colors.highlight : "none";
    const stroke = color ?? (mark.type === "highlight" ? colors.main : colors.foreground);
    return `<rect x="${mark.x * width}" y="${mark.y * height}" width="${mark.width * width}" height="${mark.height * height}" fill="${fill}" fill-opacity=".32" stroke="${stroke}" stroke-width="2"/>`;
  }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${marks}</svg>`);
}

export async function renderMarkdownScreenshot(
  asset: DocumentExportInput["assets"][number],
  step: ScreenshotPresentation,
  colors: Colors,
  maxOutputBytes: number,
  budget: MarkdownImageBudget,
  signal?: AbortSignal,
): Promise<{ bytes: Buffer; extension: "png" | "webp" }> {
  check(budget, signal);
  if (maxOutputBytes < 1) throw new DocumentExportLimitError();
  const sourceBytes = Buffer.from(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
  const source = await inspectRedactionSource(sourceBytes, budget.limits);
  check(budget, signal);
  if (source.width !== asset.width || source.height !== asset.height) throw new Error("The selected screenshot dimensions changed.");
  if (step.crop && !documentCropProjection(source, step.crop)) throw new Error("This crop is too small to export.");
  const left = step.crop ? Math.floor(step.crop.x * source.width) : 0;
  const top = step.crop ? Math.floor(step.crop.y * source.height) : 0;
  const right = step.crop ? Math.min(source.width, Math.max(left + 1, Math.ceil((step.crop.x + step.crop.width) * source.width))) : source.width;
  const bottom = step.crop ? Math.min(source.height, Math.max(top + 1, Math.ceil((step.crop.y + step.crop.height) * source.height))) : source.height;
  const width = right - left, height = bottom - top;
  // Reserve the peak live working set for this sequential Step: oriented originals,
  // expanded output and per-frame raw/PNG/base64/SVG/composite work. Earlier Steps
  // retain only encoded derivatives, already charged to the archive output budget.
  const frameBytes = source.width * source.height * 4;
  const outputBytes = width * height * source.expandedPages * 4;
  const workBytes = frameBytes * source.pages * 2 + outputBytes + frameBytes * 6;
  budget.decodedBytes = Math.max(budget.decodedBytes, workBytes);
  budget.frames += source.expandedPages;
  if (!Number.isSafeInteger(budget.decodedBytes) || budget.decodedBytes > budget.limits.maxDecodedBytes || budget.frames > budget.limits.maxFrames) throw new DocumentExportLimitError();
  const decoded = await imageBytes(
    sharp(asset.bytes, { animated: true, failOn: "warning", limitInputPixels: Math.floor(budget.limits.maxDecodedBytes / 4) }).toColourspace("srgb").ensureAlpha().raw(),
    frameBytes * source.pages, budget, signal,
  );
  if (decoded.length !== frameBytes * source.pages) throw new Error("The selected screenshot cannot be rendered safely.");
  const oriented = orientFrames(decoded, source.metadata.width!, (source.metadata.pageHeight ?? source.metadata.height)!, source.pages, source.metadata.orientation ?? 1);
  const pixels = Buffer.alloc(outputBytes);
  const delays: number[] = [];
  let destination = 0;
  for (let frame = 0; frame < source.pages; frame++) {
    check(budget, signal);
    const original = oriented.subarray(frame * frameBytes, (frame + 1) * frameBytes);
    const raw = { width: source.width, height: source.height, channels: 4 as const };
    let presentation = original;
    if (step.annotations.length) {
      const png = step.annotations.some(mark => mark.type === "blur") ? await imageBytes(sharp(original, { raw }).png(), maxOutputBytes, budget, signal) : undefined;
      const svg = overlay(step, source.width, source.height, colors, png);
      if (svg.length > budget.limits.maxDecodedBytes) throw new DocumentExportLimitError();
      presentation = await imageBytes(sharp(original, { raw }).composite([{ input: svg }]).raw(), frameBytes, budget, signal);
    }
    let remaining = source.metadata.delay?.[frame] ?? 0;
    for (let piece = 0; piece < source.repetitions[frame]!; piece++) {
      for (let y = 0; y < height; y++) {
        const start = ((top + y) * source.width + left) * 4;
        presentation.copy(pixels, (destination * height + y) * width * 4, start, start + width * 4);
      }
      const delay = Math.min(remaining, 65535);
      delays.push(delay);
      remaining -= delay;
      destination++;
    }
  }
  check(budget, signal);
  const pipeline = sharp(pixels, { raw: { width, height: height * source.expandedPages, channels: 4, ...(source.pages > 1 ? { pageHeight: height } : {}) } });
  const bytes = await imageBytes(source.pages > 1 ? pipeline.webp({ lossless: true, exact: true, delay: delays, loop: source.metadata.loop ?? 0 }) : pipeline.png(), maxOutputBytes, budget, signal);
  return { bytes, extension: source.pages > 1 ? "webp" : "png" };
}
