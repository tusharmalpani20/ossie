export class DocumentPdfUnavailableError extends Error {
  readonly status = 503;
  constructor() { super("PDF export requires a working sandboxed Chromium installation. Ask your instance administrator to check PDF_CHROMIUM_EXECUTABLE."); }
}
export class DocumentPdfTimeoutError extends Error {
  readonly status = 503;
  constructor() { super("PDF preparation timed out. Try compact images or ask your instance administrator to review the PDF rendering limit."); }
}
export class DocumentPdfRenderError extends Error {
  readonly status = 422;
  constructor() { super("This Document could not be prepared for PDF. Check its images and retry the reviewed export."); }
}
