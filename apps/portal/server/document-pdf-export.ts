import { assertDocumentPdfReady, fitDocumentPdfImages, groupDocumentPdfSteps } from "./document-pdf-ready";
import { documentExportFilename, type DocumentExportPdfOptions } from "@ossie/shared";
import { strFromU8, strToU8 } from "fflate";
import type { DocumentExportInput } from "./document-export-input";
import { documentExportLimits, DocumentExportLimitError, type DocumentExportLimits } from "./document-export-limits";
import { buildDocumentHtmlFiles } from "./document-html-export";
import { prepareDocumentPdfImages, pdfPaper } from "./document-pdf-images";
import { documentPdfStyles } from "./document-pdf-styles";

import { DocumentPdfUnavailableError, DocumentPdfTimeoutError, DocumentPdfRenderError } from "./document-pdf-errors";
export { DocumentPdfUnavailableError, DocumentPdfTimeoutError, DocumentPdfRenderError } from "./document-pdf-errors";
import { withDocumentPdfBrowser } from "./document-pdf-browser";
import { readDocumentPdfStream } from "./document-pdf-stream";
import { documentPdfOrigin as origin, installDocumentPdfResources } from "./document-pdf-resources";

/** A fresh sandboxed browser reads only exact generated resources, then returns a bounded
 * CDP stream. Cleanup is awaited on every path before HTTP admission can be released. */
export async function buildDocumentPdf(
  input: DocumentExportInput,
  pdf: DocumentExportPdfOptions,
  limits: DocumentExportLimits = documentExportLimits(),
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; filename: string }> {
  signal?.throwIfAborted();
  const deadline = performance.now() + limits.pdfTimeoutSeconds * 1000;
  const check = () => {
    signal?.throwIfAborted();
    if (performance.now() >= deadline) throw new DocumentPdfTimeoutError();
  };
  try {
    const prepared = await prepareDocumentPdfImages(input, pdf, limits, deadline, signal);
    check();
    const files = await buildDocumentHtmlFiles(prepared.input, limits, signal);
    check();
    const printCss = strToU8(documentPdfStyles(pdf));
    files["styles.css"] = new Uint8Array(Buffer.concat([files["styles.css"]!, printCss]));
    let html = strFromU8(files["index.html"]!);
    if (pdf.includeCover) html = html.replace("<header>", '<header class="pdf-cover">');
    if (!pdf.printBackground) html = html.replace("<body>", '<body class="pdf-paper">');
    if (prepared.animated) html = html.replace("</header>", '<p lang="en" class="pdf-animation-note">Animations are shown as still images of their first frame.</p></header>');
    files["index.html"] = strToU8(html);
    if (Object.values(files).reduce((sum, bytes) => sum + bytes.byteLength, 0) > limits.maxOutputBytes) throw new DocumentExportLimitError();
    return await withDocumentPdfBrowser(deadline, signal, async (browser, check) => {
      const paper = pdfPaper(pdf);
      const remaining = () => { check(); return Math.max(1, Math.floor(deadline - performance.now())); };
      const context = await browser.newContext({
        serviceWorkers: "block", acceptDownloads: false,
        viewport: { width: Math.floor((paper.width - 1.1) * 96), height: Math.floor((paper.height - 1.1) * 96) },
        locale: "en-US", timezoneId: "UTC",
      });
      context.setDefaultTimeout(remaining());
      const resources = await installDocumentPdfResources(context, files);
      const page = await context.newPage();
      await page.emulateMedia({ media: "print", reducedMotion: "reduce" });
      await page.goto(origin + "/index.html", { waitUntil: "load", timeout: remaining() });
      check();
      await assertDocumentPdfReady(page);
      if (resources.failed()) throw new DocumentPdfRenderError();
      const maxImageHeight = (paper.height - 1.1) * 96 * .72;
      await fitDocumentPdfImages(page, maxImageHeight);
      await groupDocumentPdfSteps(page, (paper.height - 1.1) * 96);
      check();
      if (resources.failed()) throw new DocumentPdfRenderError();
      const cdp = await context.newCDPSession(page);
      const result = await cdp.send("Page.printToPDF", {
        transferMode: "ReturnAsStream", printBackground: pdf.printBackground,
        paperWidth: paper.width, paperHeight: paper.height,
        marginTop: .55, marginBottom: .55, marginLeft: .55, marginRight: .55,
        displayHeaderFooter: true, headerTemplate: "<span></span>",
        footerTemplate: '<div style="font-size:9px;color:#333;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
        generateTaggedPDF: true, generateDocumentOutline: true, preferCSSPageSize: false, scale: 1,
      });
      check();
      if (!result.stream) throw new DocumentPdfRenderError();
      const bytes = await readDocumentPdfStream(cdp, result.stream, limits.maxOutputBytes, check);
      if (resources.failed()) throw new DocumentPdfRenderError();
      if (Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") throw new DocumentPdfRenderError();
      return { bytes, filename: documentExportFilename(input.draft.title, input.source, "pdf") };
    });
  } catch (error) {
    check();
    if (error instanceof DocumentExportLimitError || error instanceof DocumentPdfUnavailableError || error instanceof DocumentPdfTimeoutError || error instanceof DocumentPdfRenderError) throw error;
    throw new DocumentPdfRenderError();
  }
}
