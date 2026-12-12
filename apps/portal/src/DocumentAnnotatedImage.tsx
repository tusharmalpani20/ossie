import { AnnotationOverlay } from "./AnnotationOverlay";
import { DocumentAnnotationLabels, DocumentBlurWarning } from "./DocumentAnnotationLabels";
import { useDocumentAnnotationKey } from "./DocumentAnnotationKey";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { DocumentEditorNote, DocumentImageCallouts, DocumentNoteList, useDocumentImageCallouts } from "./DocumentImageCallouts";
import { cropProjection } from "./document-crop";
import { crowdedDocumentRows, documentNoteDetails } from "./document-callout-layout";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import "./document-annotated-image.css";
export function DocumentAnnotatedImage({
  src,
  crop,
  altText,
  contentLanguage,
  decorative = false,
  annotations,
  readerPresentation = false,
  editor = false,
  initialMarkId,
  className,
  onLoad,
  onError,
  onAnnotationSelect,
}: {
  src: string;
  crop?: DocumentCrop | null;
  altText: string;
  contentLanguage?: string;
  decorative?: boolean;
  annotations: readonly DocumentAnnotation[];
  readerPresentation?: boolean;
  editor?: boolean;
  initialMarkId?: string;
  className?: string;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: () => void;
  onAnnotationSelect?: (id: string) => void;
}) {
  const [loaded, setLoaded] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const dimensions = loaded?.src === src ? loaded : null;
  const projection =
    crop && dimensions ? cropProjection(dimensions, crop) : null;
  const labels = useRef<HTMLDivElement>(null);
  const hasRows = editor && readerPresentation && crowdedDocumentRows(annotations, crop ?? undefined).length > 0;
  // Follow marks by ID through peer edits on the drawing surface.
  const [previewId, setPreviewId] = useState(initialMarkId);
  const hoverTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), [src, hasRows, onAnnotationSelect == null]);
  function show(id: string) {
    window.clearTimeout(hoverTimer.current);
    setPreviewId(id);
  }
  function hover(id: string | null) {
    // Passing over another row on the way to the pencil must not retarget it.
    window.clearTimeout(hoverTimer.current);
    if (id) hoverTimer.current = window.setTimeout(() => setPreviewId(id), 160);
  }
  const rows = hasRows
    ? documentNoteDetails(annotations, { width: 0, height: 0 }, crop ?? undefined) : [];
  const current = Math.max(0, rows.findIndex(row => annotations[row.index]!.id === previewId));
  const row = rows[current];
  const active = row && annotations[row.index];
  const ready = readerPresentation && !row && !!dimensions && (!crop || !!projection);
  const layout = useDocumentImageCallouts(labels, annotations, crop ?? undefined, ready,
    ready && !editor ? projection?.aspectRatio ?? dimensions.width / dimensions.height : undefined);
  const key = useDocumentAnnotationKey(ready && !editor ? layout.markers : [], annotations, crop, contentLanguage);
  const naturalWidth = readerPresentation && dimensions && (!crop || projection)
    ? dimensions.width * (crop?.width ?? 1) : undefined;
  const showCaption = annotations.some((mark, index) => mark.type === "blur" || !layout.positions[index]);
  const source = (
    <div
      className="document-annotated-source"
      style={
        projection
          ? {
              position: "absolute",
              width: projection.width,
              height: projection.height,
              left: projection.left,
              top: projection.top,
            }
          : undefined
      }
    >
      <img
        src={src}
        loading={readerPresentation ? "lazy" : undefined}
        // A zero-height stack would put even distant screenshots in the
        // loading window. The natural ratio takes over as each image arrives.
        style={readerPresentation && !crop ? { aspectRatio: "auto 16 / 9" } : undefined}
        alt={decorative ? "" : altText}
        lang={decorative ? undefined : contentLanguage}
        onLoad={(event) => {
          setLoaded({
            src,
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          });
          onLoad?.(event);
        }}
        onError={onError}
      />
      <AnnotationOverlay
        annotations={annotations}
        src={src}
        onImageError={onError}
        onSelect={onAnnotationSelect}
        preview={active ? { id: active.id, show, hover } : undefined}
        review={key?.review}
        crop={crop}
      />
    </div>
  );
  return (
    <figure className={`document-annotated-image ${className ?? ""}`} tabIndex={readerPresentation && !editor ? -1 : undefined}
      style={{ maxInlineSize: naturalWidth, minInlineSize: readerPresentation && showCaption ? "min(100%, 18rem)" : undefined }}>
      {/* On tiny captures give captions enough room to wrap without stretching the bitmap. */}
      <div className="document-annotated-stage"
        style={{ paddingBottom: layout.bottom, paddingRight: layout.right, maxInlineSize: naturalWidth, marginInline: "auto" }}>
        {crop ? (
          <div
            className="document-crop-viewport"
            style={{
              aspectRatio: projection?.aspectRatio ?? 1,
              visibility: projection ? "visible" : "hidden",
            }}
            aria-busy={!dimensions}
          >
            {source}
          </div>
        ) : source}
        {readerPresentation && !row && !!annotations.length && <DocumentImageCallouts
          annotations={annotations} labels={labels} layout={layout} contentLanguage={contentLanguage} />}
        {key?.markers}
      </div>
      {crop && !dimensions && <p role="status">Loading cropped screenshot…</p>}
      {crop && dimensions && !projection && (
        <p role="status">
          This crop is too small to display. Enlarge it to preview.
        </p>
      )}
      {active && row ? <figcaption>
        <DocumentEditorNote mark={active} contentLanguage={contentLanguage} outside={row.outside}
          onEdit={onAnnotationSelect} onMove={delta => {
            const next = rows[(current + delta + rows.length) % rows.length]!;
            show(annotations[next.index]!.id);
          }} />
        {annotations.some(mark => mark.type === "blur") && <DocumentBlurWarning />}
      </figcaption> : !!annotations.length && (
        <figcaption className={readerPresentation && !showCaption ? "document-callout-screen-reader" : "document-highlight-labels"}>
          {readerPresentation ? <>
            {annotations.some(mark => mark.type === "blur") && <DocumentBlurWarning />}
            {key?.captions ?? <DocumentNoteList annotations={annotations} crop={crop ?? undefined} contentLanguage={contentLanguage}
              positions={layout.positions} image={dimensions ?? undefined} />}
          </> : <DocumentAnnotationLabels annotations={annotations} contentLanguage={contentLanguage} />}
        </figcaption>
      )}
    </figure>
  );
}
