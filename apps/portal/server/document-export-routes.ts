import { createHash } from 'node:crypto';
import type { SQL } from 'bun';
import { canonicalDocumentExportProposal, validateDocumentExportProposal, documentExportFilename } from '@ossie/shared';
import { ApiError, requirePortalOrigin, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { moveOperationId } from './document-moves';
import { reviewDocumentExport, prepareDocumentExport, assertExportNotAborted } from './document-export-source';
import { buildDocumentHtmlArchive } from './document-html-export';
import { buildDocumentMarkdownArchive } from './document-markdown-export';
import { buildDocumentPdf, DocumentPdfUnavailableError, DocumentPdfTimeoutError, DocumentPdfRenderError } from './document-pdf-export';
import { acquireDocumentExportPreparation, documentExportLimits, DocumentExportLimitError } from './document-export-limits';
import { extensionDigest } from './extension-protocol';
import type { MediaStorage } from './media-storage';

let reviews = 0;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export async function documentExportRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/contents\/([^/]+)\/exports\/([^/]+)$/.exec(url.pathname);
  if (!route) return null;
  let admitted = false, releasePreparation: (() => void) | null = null, review = route[2] === 'review';
  try {
    if (!auth) throw new ApiError(401, 'Sign in to continue.');
    const id = requiredDraftId(route[1]!);
    if (url.search) throw new ApiError(422, 'Use the exact Document export endpoint.');
    if (request.method !== (review ? 'GET' : 'POST')) throw new ApiError(405, 'Use GET to review an export or POST to prepare it.');
    const limits = documentExportLimits();
    if (review ? reviews >= 128 : !(releasePreparation = acquireDocumentExportPreparation(limits))) throw new ApiError(503, 'Export preparation is busy. Try again.');
    if (review) reviews++;
    admitted = true;
    assertExportNotAborted(request.signal);
    if (review) return Response.json(await reviewDocumentExport(db, auth, id, request.signal), { headers });
    const requestId = moveOperationId(route[2]);
    requirePortalOrigin(request, origin);
    const proposal = validateDocumentExportProposal(await finishBody(request, 16384));
    if (!proposal) throw new ApiError(422, 'Review the exact Document source, theme and export options.');
    const proposalDigest = extensionDigest(canonicalDocumentExportProposal(proposal));
    const result = await prepareDocumentExport(db, storage, auth, id, proposal, limits, request.signal,
      async input => {
        const output = proposal.format === 'pdf'
          ? await buildDocumentPdf(input, proposal.pdf, limits, request.signal)
          : proposal.format === 'markdown'
            ? await buildDocumentMarkdownArchive(input, limits, request.signal)
            : await buildDocumentHtmlArchive(input, limits, request.signal);
        const filenamePattern = proposal.format === 'pdf' ? /^[a-z0-9-]+\.pdf$/ : /^[a-z0-9-]+\.zip$/;
        if (output.filename !== documentExportFilename(input.draft.title, proposal.source, proposal.format)
          || !filenamePattern.test(output.filename) || output.filename.length >= 100) throw Error('Invalid export filename');
        if (!(output.bytes instanceof Uint8Array) || !(output.bytes.buffer instanceof ArrayBuffer) || !output.bytes.length || output.bytes.length > limits.maxOutputBytes) throw new DocumentExportLimitError();
        if (proposal.format === 'pdf' && new TextDecoder().decode(output.bytes.subarray(0, 5)) !== '%PDF-') throw Error('Invalid PDF output');
        return { ...output, archiveDigest: createHash('sha256').update(output.bytes).digest('hex') };
      });
    assertExportNotAborted(request.signal);
    const responseBytes = new Uint8Array(result.bytes.buffer as ArrayBuffer, result.bytes.byteOffset, result.bytes.byteLength);
    return new Response(responseBytes, { headers: { ...headers, 'Content-Type': proposal.format === 'pdf' ? 'application/pdf' : 'application/zip',
      'Content-Disposition': `attachment; filename="${result.filename}"`, 'Content-Length': String(result.bytes.length),
      'X-Ossie-Export-Request': requestId, 'X-Ossie-Export-Proposal': proposalDigest,
      'X-Ossie-Export-Sha256': result.archiveDigest, 'X-Ossie-Export-Filename': result.filename } });
  } catch (error) {
    const known = error instanceof ApiError;
    const pdfFailure = error instanceof DocumentPdfUnavailableError || error instanceof DocumentPdfTimeoutError || error instanceof DocumentPdfRenderError;
    const message = known && error.status === 408 ? 'Export preparation was cancelled or interrupted. Try again.'
      : known && error.status === 413 ? 'The export proposal is too large.'
      : known || pdfFailure ? error.message : error instanceof DocumentExportLimitError ? error.message : 'This export could not be prepared. Try again.';
    return Response.json({ error: message,
      ...(known && error.fields ? { fields: error.fields } : {}) }, { status: known || pdfFailure ? error.status : error instanceof DocumentExportLimitError ? 413 : 503, headers });
  } finally { if (admitted && review) reviews--; releasePreparation?.(); }
}
