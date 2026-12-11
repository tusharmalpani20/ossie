import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { Dialog, DialogContent, DialogTitle } from '@ossie/ui/components/dialog';
import { IconButton } from '@ossie/ui/components/icon-button';
import { DownloadActionIcon } from '@ossie/ui/components/ossie-action-icons';

export function DocumentPdfPreview({ bytes, checking, downloadError, downloadStatus, onClose, onDownload, returnFocus }: {
  bytes: Uint8Array;
  checking: boolean;
  downloadError: string;
  downloadStatus: string;
  onClose(): void;
  onDownload(): void;
  returnFocus(): HTMLElement | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [pageArea, setPageArea] = useState<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!pageArea) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(pageArea);
    return () => observer.disconnect();
  }, [pageArea]);

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
        import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      if (cancelled) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      // PDF.js transfers its input to the worker. Keep the original bytes for Download.
      task = getDocument({ data: new Uint8Array(bytes), useWasm: false });
      const document = await task.promise;
      if (!cancelled) setPdf(document);
    }
    void load().catch(() => { if (!cancelled) setError(true); });
    return () => {
      cancelled = true;
      void task?.destroy().catch(() => {});
    };
  }, [bytes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !pdf || width <= 0) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    setRendered(false);
    setError(false);
    async function paint(target: HTMLCanvasElement, document: PDFDocumentProxy) {
      const image = await document.getPage(page);
      if (cancelled) return;
      const original = image.getViewport({ scale: 1 });
      const scale = Math.min(width, 800) / original.width * zoom / 100;
      const density = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = image.getViewport({ scale: scale * density });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      target.style.width = `${viewport.width / density}px`;
      task = image.render({ canvas: target, viewport });
      await task.promise;
      if (!cancelled) setRendered(true);
    }
    void paint(canvas, pdf).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; task?.cancel(); };
  }, [pdf, page, zoom, width]);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="document-pdf-preview-dialog" initialFocus={heading} finalFocus={returnFocus}>
      <DialogTitle ref={heading} tabIndex={-1}>PDF preview</DialogTitle>
      <div className="document-pdf-preview-toolbar">
        <div role="group" aria-label="Pages">
          <IconButton label="Previous page" variant="neutral" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft /></IconButton>
          <span aria-live="polite">{pdf ? `Page ${page} of ${pdf.numPages}` : 'Pages'}</span>
          <IconButton label="Next page" variant="neutral" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage(page + 1)}><ChevronRight /></IconButton>
        </div>
        <div role="group" aria-label="Zoom">
          <IconButton label="Zoom out" variant="neutral" disabled={!pdf || zoom <= 75} onClick={() => setZoom(zoom - 25)}><ZoomOut /></IconButton>
          <span aria-live="polite">{zoom}%</span>
          <IconButton label="Zoom in" variant="neutral" disabled={!pdf || zoom >= 200} onClick={() => setZoom(zoom + 25)}><ZoomIn /></IconButton>
        </div>
        <IconButton label={checking ? 'Checking download access…' : 'Download PDF'} disabled={checking} focusableWhenDisabled={checking} onClick={onDownload}><DownloadActionIcon /></IconButton>
      </div>
      {downloadError && <p role="alert">{downloadError}</p>}
      {downloadStatus && <p role="status">{downloadStatus}</p>}
      <div className="document-pdf-preview-viewport" role="region" aria-label="PDF page" tabIndex={0}>
        <div className="document-pdf-preview-page" ref={setPageArea}>
          {error ? <p role="alert">This page couldn’t be previewed. You can still download the PDF.</p> : !rendered && <p role="status">Loading page…</p>}
          <canvas ref={canvasRef} hidden={!rendered || error} role="img" aria-label={`PDF page ${page}`} />
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
