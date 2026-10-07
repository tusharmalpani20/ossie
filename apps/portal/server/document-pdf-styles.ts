import type { DocumentExportPdfOptions } from "@ossie/shared";
import { pdfPaper } from "./document-pdf-images";

export function documentPdfStyles(pdf: DocumentExportPdfOptions) {
  const paper = pdfPaper(pdf);
  const printableHeight = (paper.height - 1.1) * 96;
  const imageHeight = printableHeight * .72;
  // Exact print colors can override Chromium's background flag; paper mode also
  // clears the canvas explicitly, while screenshot and SVG colors stay exact.
  return `
    @media print {
      html { print-color-adjust: ${pdf.printBackground ? "exact" : "economy"}; -webkit-print-color-adjust: ${pdf.printBackground ? "exact" : "economy"}; background: ${pdf.printBackground ? "var(--background)" : "#fff"}; }
      body { padding: 0; margin: 0; font-size: 11pt; }
      main { max-width: none; margin: 0; }
      h1 { font-size: 30pt; } h2 { font-size: 20pt; } h3 { font-size: 15pt; }
      h1, h2, h3, .callout-label { break-after: avoid-page; }
      p, li { orphans: 3; widows: 3; }
      section { margin-block: 18pt; }
      article, .callout, figure, figcaption, nav { break-inside: auto; box-shadow: none; }
      article, .callout { padding: 10pt; margin-block: 12pt; }
      figure { margin-block: 12pt; break-inside: avoid-page; }
      .pdf-short-step { break-inside: avoid-page; }
      .pdf-source-link { break-before: avoid-page; font-size: 11pt; }
      figcaption { padding: 8pt 0; break-inside: avoid-page; }
      .document-annotated-source, .document-crop-viewport, .gif img { break-inside: avoid-page; }
      .document-annotated-source img { max-height: none; height: auto; }
      .document-crop-viewport .document-annotated-source img { max-height: none; }
      .pdf-image-wrapper { margin-inline: auto; }
      .gif img { max-height: ${imageHeight}px; width: auto; max-width: 100%; margin-inline: auto; }
      .document-cover { ${pdf.includeCover ? "" : "display: none;"} }
      .document-cover img { max-height: ${imageHeight * .5}px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .pdf-cover { min-height: ${printableHeight - 16}px; padding-top: ${printableHeight * .15}px; break-after: page; }
      .pdf-cover > :last-child { margin-bottom: 0; }
      nav { break-after: page; }
      .pdf-animation-note { font-size: 10pt; color: var(--muted-ink); }
      body.pdf-paper, body.pdf-paper main { background: transparent; }
      .document-annotated-source, .gif img { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body.pdf-paper main, body.pdf-paper .source-label, body.pdf-paper a, body.pdf-paper .pdf-animation-note { color: #111; }
      body.pdf-paper nav, body.pdf-paper article, body.pdf-paper .callout { background: transparent; border-color: #777; }
      body.pdf-paper hr { border-color: #777; }
    }
  `;
}
