import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownBody } from "../src/MarkdownBody";
import { neutralThemeCss } from "./document-export-theme";
import { appearanceFontPairs } from "@ossie/ui/lib/appearance";
import { zipSync, strToU8 } from "fflate";
import { dirname, resolve } from "node:path";
import {
  documentCropProjection,
  documentStepImageDescription,
  displayedDocumentArrow,
  documentExportFilename,
  draftBodyLink,
  validateDraftSourceUrl,
  validateDocumentIcon,
  type DraftBodyBlock,
  type DraftInline,
  type DocumentStep,
} from "@ossie/shared";
import {
  documentExportLimits,
  DocumentExportLimitError,
  type DocumentExportLimits,
} from "./document-export-limits";

export type { DocumentExportInput as DocumentHtmlExportInput } from "./document-export-input";
import type { DocumentExportInput as DocumentHtmlExportInput } from "./document-export-input";

const escape = (value: string) => value.replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;"
}[c]!));
const safeLink = (value: string) => {
  try {
    draftBodyLink(value);
    return true;
  }
  catch {
    return false;
  }
};
const safeSourceLink = (value: string) => {
  try { return validateDraftSourceUrl(value) !== null; }
  catch { return false; }
};

function inline(node: DraftInline): string {
  if (node.type === "hardBreak")
    return "<br>";
  let text = escape(node.text);
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold")
      text = `<strong>${text}</strong>`;
    if (mark.type === "italic")
      text = `<em>${text}</em>`;
    if (mark.type === "link" && safeLink(mark.attrs.href))
      text = `<a href="${escape(mark.attrs.href)}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>`;
  }
  return text;
}

function bodyBlock(block: DraftBodyBlock): string {
  if (block.type === "markdown") return renderToStaticMarkup(createElement(MarkdownBody, { source: block.text }));
  if (block.type === "paragraph")
    return `<p>${block.content.map(inline).join("")}</p>`;
  if (block.type === "heading")
    return `<h${block.attrs.level}>${block.content.map(inline).join("")}</h${block.attrs.level}>`;
  const children = block.content.map(i => `<li>${i.content.map(bodyBlock).join("")}</li>`).join("");
  return block.type === "bulletList" ? `<ul>${children}</ul>` : `<ol start="${block.attrs.start}">${children}</ol>`;
}

let reader: Promise<Uint8Array> | undefined;

function readerScript() {
  return reader ??= Bun.build({
    entrypoints: [resolve(import.meta.dir, "document-html-reader.ts")],
    target: "browser",
    minify: true
  }).then(async (result) => {
    if (!result.success || result.outputs.length !== 1)
      throw new Error("Could not build offline reader");
    return new Uint8Array(await result.outputs[0]!.arrayBuffer());
  }).catch(error => {
    reader = undefined;
    throw error;
  });
}

export async function buildDocumentHtmlFiles(input: DocumentHtmlExportInput, limits: DocumentExportLimits = documentExportLimits(), signal?: AbortSignal): Promise<Record<string, Uint8Array>> {
  signal?.throwIfAborted();
  const icon = validateDocumentIcon(input.draft.icon);
  const files: Record<string, Uint8Array> = {}, paths = new Map<string, string>(), assets = new Map(input.assets.map(a => [a.id, a]));
  let total = 0;
  const add = (path: string, bytes: Uint8Array) => {
    signal?.throwIfAborted();
    total += bytes.byteLength;
    if (total > limits.maxOutputBytes)
      throw new DocumentExportLimitError();
    files[path] = bytes;
  };
  if (input.assets.length > limits.maxAssets || assets.size !== input.assets.length || input.assets.reduce((s, a) => s + a.bytes.byteLength, 0) + Buffer.byteLength(JSON.stringify(input.draft), "utf8") > limits.maxInputBytes)
    throw new DocumentExportLimitError();
  const referenced = new Set([...(input.draft.cover ? [input.draft.cover.assetId] : []), ...input.draft.sections.flatMap(s => s.blocks.flatMap(b => b.type === "gif" ? [b.assetId] : b.type === "step" && b.assetId ? [b.assetId] : []))]);
  if (referenced.size !== assets.size || [...assets.keys()].some(id => !referenced.has(id)))
    throw new Error("Export media do not match the selected Document");
  for (const [index, id] of [...referenced].entries()) {
    const asset = assets.get(id);
    if (!asset)
      throw new Error("A screenshot is unavailable for export");
    const extension = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
      "image/gif": "gif"
    }[asset.mimeType];
    if (!extension || !Number.isSafeInteger(asset.width) || !Number.isSafeInteger(asset.height) || asset.width <= 0 || asset.height <= 0)
      throw new Error("Invalid export media");
    const path = `media/asset-${index + 1}.${extension}`;
    paths.set(id, path);
    add(path, asset.bytes);
  }
  let fontCss = "";
  const uiRoot = resolve(import.meta.dir, "../../../packages/ui");
  const pair = Object.hasOwn(appearanceFontPairs, input.fontPair) ? appearanceFontPairs[input.fontPair] : null;
  if (!pair) throw new Error("This publication font pair is unavailable for export.");
  for (const [fontIndex, font] of [pair.display, pair.body].entries()) {
    const entry = font.stylesheet;
    const cssPath = Bun.resolveSync(entry, uiRoot), css = await Bun.file(cssPath).text();
    let rewritten = css;
    for (const match of css.matchAll(/url\((\.\/files\/([a-z0-9-]+\.woff2))\)/g)) {
      const path = `fonts/font-${fontIndex + 1}-${match[2]}`;
      add(path, new Uint8Array(await Bun.file(resolve(dirname(cssPath), match[1]!)).arrayBuffer()));
      rewritten = rewritten.replace(match[0], `url("${path}")`);
    }
    add(`fonts/LICENSE-${fontIndex + 1}.txt`, new Uint8Array(await Bun.file(resolve(dirname(cssPath), "LICENSE")).arrayBuffer()));
    fontCss += rewritten + "\n";
  }
  const themeCss = await Bun.file(Bun.resolveSync("@ossie/ui/themes.css", import.meta.dir)).text();
  const calloutCss = await Bun.file(resolve(import.meta.dir, "../src/document-image-callouts.css")).text();
  add("styles.css", strToU8(fontCss + (input.options.themeColors ? themeCss : neutralThemeCss(themeCss)) +
    "\n" + await Bun.file(resolve(import.meta.dir, "document-html-export.css")).text() + "\n" + calloutCss));
  add("reader.js", await readerScript());
  let imageNumber = 0, stepNumber = 0;
  function image(step: DocumentStep): string {
    if (!step.assetId)
      return "";
    const asset = assets.get(step.assetId)!, src = paths.get(step.assetId)!, number = ++imageNumber, viewport = {
      width: asset.width,
      height: asset.height
    };
    const projection = step.crop ? documentCropProjection(viewport, step.crop) : null;
    if (step.crop && !projection)
      throw new Error("This crop is too small to export");
    const blur = step.annotations.some(m => m.type === "blur"), defs = blur ? `<defs><filter id="blur-${number}" filterUnits="userSpaceOnUse" x="${-asset.width * 0.024}" y="${-asset.width * 0.024}" width="${asset.width * 1.048}" height="${asset.height + asset.width * 0.048}"><feGaussianBlur stdDeviation="${asset.width * 0.008} ${asset.width * 0.008}" edgeMode="duplicate"/></filter>${step.annotations.map((m, i) => m.type === "blur" ? `<clipPath id="clip-${number}-${i}" clipPathUnits="userSpaceOnUse"><rect x="${m.x * asset.width}" y="${m.y * asset.height}" width="${m.width * asset.width}" height="${m.height * asset.height}"/></clipPath>` : "").join("")}</defs>` : "";
    const marks = step.annotations.map((m, i) => {
      if (m.type === "blur")
        return `<g data-mark="${i}" class="document-blur" clip-path="url(#clip-${number}-${i})"><image href="${src}" x="0" y="0" width="${asset.width}" height="${asset.height}" preserveAspectRatio="none" filter="url(#blur-${number})"/></g>`;
      const appearance = m.color ? ` data-annotation-color="${escape(m.color)}"` : "";
      if (m.type === "arrow") {
        const p = displayedDocumentArrow(m, viewport);
        return `<g data-mark="${i}"${appearance}><line class="document-arrow-line" x1="${p.start.x}" y1="${p.start.y}" x2="${p.end.x}" y2="${p.end.y}"/><polygon class="document-arrow-head" points="${p.head.map(p => `${p.x},${p.y}`).join(" ")}"/></g>`;
      }
      return `<rect data-mark="${i}" class="${m.type === "box" ? "document-box" : "document-highlight"}"${appearance} x="${m.x * asset.width}" y="${m.y * asset.height}" width="${m.width * asset.width}" height="${m.height * asset.height}"/>`;
    }).join("");
    const source = `<div class="document-annotated-source" data-number="${number}" data-annotations="${escape(JSON.stringify(step.annotations))}"${projection ? ` style="position:absolute;width:${projection.width};height:${projection.height};left:${projection.left};top:${projection.top}"` : ""}><img src="${src}" width="${asset.width}" height="${asset.height}" alt="${escape(documentStepImageDescription(step))}"><svg viewBox="0 0 ${asset.width} ${asset.height}" preserveAspectRatio="none" aria-hidden="true">${defs}${marks}</svg></div>`;
    const screenshot = projection ? `<div class="document-crop-viewport" style="aspect-ratio:${projection.aspectRatio}">${source}</div>` : source;
    if (!input.options.includeCaptions || !step.annotations.length) return `<figure>${screenshot}</figure>`;
    const locale = escape(input.draft.locale);
    const crop = step.crop ? ` data-callout-crop="${escape(JSON.stringify(step.crop))}"` : "";
    const captions = step.annotations.map((mark, index) =>
      `<li value="${index + 1}"><span class="document-callout-number" aria-hidden="true">${index + 1}</span><span lang="${locale}">${escape(mark.label)}</span></li>`).join("");
    const labels = step.annotations.map(mark => `<span class="document-callout-label">${escape(mark.label)}</span>`).join("");
    return `<figure><div class="document-annotated-stage"${crop}>${screenshot}<div class="document-callout-measurer" aria-hidden="true" lang="${locale}">${labels}</div><div class="document-image-callouts" aria-hidden="true" lang="${locale}"></div></div><figcaption lang="en">${blur ? "<p>Blur changes appearance only. The original screenshot still contains these pixels.</p>" : ""}<ol class="document-callout-caption-list" aria-label="Screenshot annotations">${captions}</ol></figcaption></figure>`;
  }
  const sections = input.draft.sections.map((section, index) => `<section id="section-${index + 1}"><h2>${escape(section.title)}</h2>${section.blocks.map(block => {
    if (block.type === "divider")
      return "<hr>";
    if (block.type === "header")
      return `<h3>${escape(block.title)}</h3>`;
    if (block.type === "gif")
      return `<figure class="gif"><img src="${paths.get(block.assetId)!}" alt="${escape(block.decorative ? "" : block.altText)}"></figure>`;
    if (block.type === "step")
      return `<article><h3>${++stepNumber}. ${escape(block.title)}</h3>${block.body.content.map(bodyBlock).join("")}${image(block)}${input.options.includeSourceLinks && block.sourceUrl && safeSourceLink(block.sourceUrl) ? `<p><a href="${escape(block.sourceUrl)}" lang="en" target="_blank" rel="noopener noreferrer nofollow">Source page</a></p>` : ""}</article>`;
    return `<div${block.type === "text" ? "" : ` class="callout ${block.type}"`} >${block.type === "text" ? "" : `<p lang="en" class="callout-label">${block.type === "tip" ? "Tip" : "Alert"}</p>`}${block.body.content.map(bodyBlock).join("")}</div>`;
  }).join("")}</section>`).join("");
  const contents = input.options.includeContents ? `<nav lang="en" aria-label="Contents"><h2>Contents</h2><ol>${input.draft.sections.map((s, i) => `<li><a lang="${s.title ? escape(input.draft.locale) : "en"}" href="#section-${i + 1}">${escape(s.title || `Section ${i + 1}`)}</a></li>`).join("")}</ol></nav>` : "";
  const cover = input.draft.cover;
  const coverAsset = cover ? assets.get(cover.assetId)! : null;
  const coverHtml = cover && coverAsset ? `<figure class="document-cover"><img src="${paths.get(cover.assetId)!}" width="${coverAsset.width}" height="${coverAsset.height}" alt="${escape(cover.decorative ? "" : cover.altText)}"></figure>` : "";
  const titleHtml = `<h1>${escape(input.draft.title)}</h1>`;
  const headingHtml = icon ? `<div class="document-title"><span class="document-icon" aria-hidden="true">${escape(icon)}</span>${titleHtml}</div>` : titleHtml;
  const html = [
    '<!doctype html>',
    `<html lang="${escape(input.draft.locale)}" data-ossie-theme="${input.theme}" data-ossie-font-pair="${input.fontPair}" data-export-colors="${input.options.themeColors}">`,
    '<head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'none'">`,
    `<title>${escape(input.draft.title)}</title>`,
    '<link rel="stylesheet" href="styles.css"><script src="reader.js" defer></script>',
    '</head><body><main><header>',
    `<p lang="en" class="source-label">${escape(input.sourceLabel)}</p>`,
    `${coverHtml}${headingHtml}<p>${escape(input.draft.summary)}</p>`,
    `</header>${contents}${sections}</main></body></html>`,
  ].join("");
  add("index.html", strToU8(html));
  add("README.txt", strToU8("Ossie packaged HTML Document\n\nExtract the entire ZIP, then open index.html. Keep styles.css, reader.js, fonts and media together. All reading resources are included; reading makes no network requests. Explicit outbound links may open their destinations.\n\nThis is a standalone copy of the chosen saved source and reviewed publication appearance. Subsequent edits, Link revocation or access changes do not erase downloaded files. Crop and annotations are display treatments. Blur and crop retain original screenshot pixels in media; they do not redact confidential content. True Redaction uses the selected derivative supplied by the Document. Animated GIFs remain animated. Font licenses are included in fonts. Characters outside bundled font coverage use available system fallback fonts.\n"));
  signal?.throwIfAborted();
  return files;
}

export async function buildDocumentHtmlArchive(input: DocumentHtmlExportInput, limits: DocumentExportLimits = documentExportLimits(), signal?: AbortSignal): Promise<{ bytes: Uint8Array<ArrayBuffer>; filename: string }> {
  const files = await buildDocumentHtmlFiles(input, limits, signal);
  signal?.throwIfAborted();
  const bytes = zipSync(files, { level: 6 });
  signal?.throwIfAborted();
  if (bytes.byteLength > limits.maxOutputBytes) throw new DocumentExportLimitError();
  return { bytes, filename: documentExportFilename(input.draft.title, input.source) };
}
