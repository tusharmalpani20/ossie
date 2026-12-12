import { zipSync, strToU8 } from "fflate";
import { documentStepImageDescription, documentExportFilename, draftBodyLink, validateDraftSourceUrl, validateDocumentIcon, type DraftBodyBlock, type DraftInline } from "@ossie/shared";
import type { DocumentExportInput } from "./document-export-input";
import { documentExportLimits, DocumentExportLimitError, type DocumentExportLimits } from "./document-export-limits";
import { documentExportAnnotationColors } from "./document-export-theme";
import { renderMarkdownScreenshot, type MarkdownImageBudget } from "./document-markdown-image";
import { annotationIntersectsCrop } from "../src/annotation-geometry";

/** Escape all ASCII punctuation; entities preserve author newlines without introducing blocks. */
function text(value: string): string {
  return value.replace(/[!-\/:-@\[-`{-~]/g, "\\$&").replace(/^ /, "&#32;").replace(/\t/g, "&#9;").replace(/\r/g, "&#13;").replace(/\n/g, "&#10;");
}
function escapedDestination(value: string) {
  // CommonMark decodes entities in destinations; keep literal URL ampersands.
  return value.replace(/[<>"\\]/g, character => encodeURIComponent(character)).replace(/&/g, "&amp;");
}
function destination(value: string): string | null {
  try {
    draftBodyLink(value);
    return escapedDestination(value);
  } catch {
    return null;
  }
}
function sourceDestination(value: string): string | null {
  try {
    validateDraftSourceUrl(value);
    // Accepted source spelling can contain URL whitespace. CommonMark needs a
    // serialized destination, while the saved source itself stays literal.
    return escapedDestination(new URL(value).href);
  } catch { return null; }
}
function inline(node: DraftInline): string {
  if (node.type === "hardBreak") return "<span></span><br />";
  if (!node.marks?.length || !node.text.trim()) return text(node.text);
  const [, leading = "", content = "", trailing = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(node.text)!;
  let rendered = text(content);
  let emphasized = false;
  for (const mark of node.marks) {
    if (mark.type === "bold") { rendered = `**${rendered}**`; emphasized = true; }
    if (mark.type === "italic") { rendered = `*${rendered}*`; emphasized = true; }
    if (mark.type === "link") {
      const href = destination(mark.attrs.href);
      if (href) rendered = `[${rendered}](<${href}>)`;
    }
  }
  // A fixed empty span prevents a leading comment becoming an HTML block;
  // inline comments fence delimiter runs/punctuation between native inline nodes.
  // They contain no author text and add no visible characters to the parsed result.
  if (emphasized) rendered = `<span></span><!--ossie-inline-->${rendered}<!--ossie-inline-->`;
  return text(leading) + rendered + text(trailing);
}
function bodyBlock(block: DraftBodyBlock): string {
  if (block.type === "markdown") return block.text;
  if (block.type === "paragraph") return block.content.map(inline).join("");
  if (block.type === "heading") return `${"#".repeat(block.attrs.level)} ${block.content.map(inline).join("")}`;
  return block.content.map((item, index) => {
    const marker = block.type === "bulletList" ? "- " : `${block.attrs.start + index}. `;
    const content = item.content.map(bodyBlock).join("\n\n");
    return content.split("\n").map((line, lineIndex) => (lineIndex ? " ".repeat(marker.length) : marker) + line).join("\n");
  }).join("\n\n");
}

export async function buildDocumentMarkdownArchive(
  input: DocumentExportInput,
  limits: DocumentExportLimits = documentExportLimits(),
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; filename: string }> {
  signal?.throwIfAborted();
  const icon = validateDocumentIcon(input.draft.icon);
  const files: Record<string, Uint8Array> = {};
  const assets = new Map(input.assets.map(asset => [asset.id, asset]));
  const paths = new Map<string, string>();
  const referenced = new Set([...(input.draft.cover ? [input.draft.cover.assetId] : []), ...input.draft.sections.flatMap(section => section.blocks.flatMap(block => block.type === "gif" ? [block.assetId] : block.type === "step" && block.assetId ? [block.assetId] : []))]);
  const inputBytes = Buffer.byteLength(JSON.stringify(input.draft), "utf8") + input.assets.reduce((sum, asset) => sum + asset.bytes.byteLength, 0);
  if (input.assets.length > limits.maxAssets || assets.size !== input.assets.length || inputBytes > limits.maxInputBytes) throw new DocumentExportLimitError();
  if (referenced.size !== assets.size || [...referenced].some(id => !assets.has(id))) throw new Error("Export media do not match the selected Document.");
  let outputBytes = 0;
  const add = (path: string, bytes: Uint8Array) => {
    signal?.throwIfAborted();
    outputBytes += bytes.byteLength;
    if (outputBytes > limits.maxOutputBytes) throw new DocumentExportLimitError();
    files[path] = bytes;
  };
  for (const [index, id] of [...referenced].entries()) {
    const asset = assets.get(id)!;
    const extension = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }[asset.mimeType];
    if (!extension) throw new Error("The selected screenshot format is unavailable.");
    const path = `media/asset-${index + 1}.${extension}`;
    paths.set(id, path);
    add(path, asset.bytes);
  }
  const imageLimits = { maxDecodedBytes: limits.maxRenderBytes, maxFrames: limits.maxRenderFrames, timeoutSeconds: limits.renderTimeoutSeconds };
  const budget: MarkdownImageBudget = { decodedBytes: 0, frames: 0, deadline: performance.now() + imageLimits.timeoutSeconds * 1000, limits: imageLimits };
  const colors = await documentExportAnnotationColors(input.theme, input.options.themeColors);
  signal?.throwIfAborted();
  let presentationNumber = 0, stepNumber = 0;
  const sections: string[] = [];
  for (const [index, section] of input.draft.sections.entries()) {
    const blocks: string[] = [];
    for (const block of section.blocks) {
      signal?.throwIfAborted();
      if (block.type === "divider") { blocks.push("---"); continue; }
      if (block.type === "header") { blocks.push(`### ${text(block.title)}`); continue; }
      if (block.type === "gif") { blocks.push(`![${text(block.decorative ? "" : block.altText)}](${paths.get(block.assetId)!})`); continue; }
      if (block.type === "text") { blocks.push(block.body.content.map(bodyBlock).join("\n\n")); continue; }
      if (block.type === "tip" || block.type === "alert") {
        const body = block.body.content.map(bodyBlock).join("\n\n");
        blocks.push(`> **${block.type === "tip" ? "Tip" : "Alert"}**\n>\n${body.split("\n").map(line => `>${line ? " " + line : ""}`).join("\n")}`);
        continue;
      }
      if (block.type !== "step") throw new Error("This Document contains an unsupported block.");
      const step = [`### ${++stepNumber}. ${text(block.title)}`, block.body.content.map(bodyBlock).join("\n\n")];
      if (block.assetId) {
        const originalPath = paths.get(block.assetId)!;
        let path = originalPath;
        if (block.crop || block.annotations.length) {
          const presentation = await renderMarkdownScreenshot(assets.get(block.assetId)!, block, colors, limits.maxOutputBytes - outputBytes, budget, signal);
          path = `media/presentation-${++presentationNumber}.${presentation.extension}`;
          add(path, presentation.bytes);
        }
        step.push(`![${text(documentStepImageDescription(block))}](${path})`);
        if (path !== originalPath) step.push(`[Original screenshot](${originalPath})`);
        if (input.options.includeCaptions && block.annotations.length) {
          const captions = block.annotations.map(mark => {
            const kind = { arrow: "Arrow", box: "Box", blur: "Blur", highlight: "Highlight" }[mark.type];
            const outside = annotationIntersectsCrop(mark, block.crop) ? "" : " (outside crop)";
            return `- ${kind}${outside}: ${text(mark.label)}`;
          }).join("\n");
          step.push(`**Annotations:**\n\n${captions}`);
          if (block.annotations.some(mark => mark.type === "blur")) step.push("Blur changes appearance only. The original screenshot still contains these pixels.");
        }
      }
      const href = block.sourceUrl && sourceDestination(block.sourceUrl);
      if (input.options.includeSourceLinks && href) step.push(`[Source page](<${href}>)`);
      blocks.push(step.filter(Boolean).join("\n\n"));
    }
    sections.push(`<a id="section-${index + 1}"></a>\n\n## ${text(section.title)}\n\n${blocks.join("\n\n")}`);
  }
  const contents = input.options.includeContents ? `## Contents\n\n${input.draft.sections.map((section, index) => `- [${text(section.title || `Section ${index + 1}`)}](#section-${index + 1})`).join("\n")}` : "";
  const cover = input.draft.cover;
  const coverImage = cover ? `![${text(cover.decorative ? "" : cover.altText)}](${paths.get(cover.assetId)!})` : "";
  const guide = [`# ${icon ? `${text(icon)} ` : ""}${text(input.draft.title)}`, coverImage, text(input.sourceLabel), text(input.draft.summary), contents, ...sections].filter(Boolean).join("\n\n") + "\n";
  add("guide.md", strToU8(guide));
  add("README.txt", strToU8([
    "Ossie packaged Markdown Document", "",
    `Content language: ${input.draft.locale}. Markdown readers control language presentation; configure the reader for this language.`, "",
    "Extract the complete ZIP. Open guide.md in a CommonMark-compatible Markdown reader and keep the media folder beside it. Reading resources are local; explicit outbound links may open their destinations. The reader controls page typography and appearance; no fonts or themed Markdown page are bundled. Theme colors apply only to rendered annotation marks.", "",
    "Cancelled preparation produces no archive. An already running native image stage may finish or time out before server resources are released.", "",
    "Exact selected screenshot originals are retained as media/asset-N.ext. Cropped or annotated Steps use separate media/presentation-N.png or lossless animated WebP derivatives. Animated screenshot presentations retain the visible frame timeline and loop; GIF blocks stay byte-identical. Crop bounds round outward to whole source pixels. Section anchors and invisible emphasis boundary spans/comments are generated static HTML; enable safe inline HTML for these CommonMark features.", "",
    "Crop and Blur alter presentation only. Original pixels remain in packaged media; neither treatment redacts confidential content. True Redaction uses the source derivative already selected by the Document, and no pre-redaction original is included. Downloaded standalone copies remain after edits, Link revocation or access changes.", "",
  ].join("\n")));
  signal?.throwIfAborted();
  if (performance.now() >= budget.deadline) throw new Error("This Document exceeded the image rendering time limit.");
  const bytes = zipSync(files, { level: 6 });
  signal?.throwIfAborted();
  if (performance.now() >= budget.deadline) throw new Error("This Document exceeded the image rendering time limit.");
  if (bytes.byteLength > limits.maxOutputBytes) throw new DocumentExportLimitError();
  return { bytes, filename: documentExportFilename(input.draft.title, input.source, "markdown") };
}
