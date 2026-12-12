import { AnnotationOverlay } from "./AnnotationOverlay";
import { DocumentAnnotationLabels, DocumentBlurWarning } from "./DocumentAnnotationLabels";
import { useRef, useState, type SyntheticEvent } from "react";
import { DocumentImageCallouts, DocumentNoteList, useDocumentImageCallouts } from "./DocumentImageCallouts";
import { cropProjection } from "./document-crop";
import { crowdedDocumentRows } from "./document-callout-layout";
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
  const layout = useDocumentImageCallouts(labels, annotations, crop ?? undefined,
    readerPresentation && !!dimensions && (!crop || !!projection));
  const hasRows = readerPresentation && crowdedDocumentRows(annotations, crop ?? undefined).length > 0;
  const naturalWidth = readerPresentation && dimensions && (!crop || projection)
    ? dimensions.width * (crop?.width ?? 1) + layout.right : undefined;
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
        crop={crop}
      />
    </div>
  );
  return (
    <figure className={`document-annotated-image ${className ?? ""}`}
      style={{ maxInlineSize: naturalWidth, minInlineSize: readerPresentation && showCaption ? "min(100%, 18rem)" : undefined }}>
      {/* On tiny captures give captions enough room to wrap without stretching the bitmap. */}
      <div className="document-annotated-stage" data-row-notes={hasRows || undefined}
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
        {readerPresentation && !!annotations.length && <DocumentImageCallouts
          annotations={annotations} labels={labels} layout={layout} contentLanguage={contentLanguage} />}
      </div>
      {crop && !dimensions && <p role="status">Loading cropped screenshot…</p>}
      {crop && dimensions && !projection && (
        <p role="status">
          This crop is too small to display. Enlarge it to preview.
        </p>
      )}
      {!!annotations.length && (
        <figcaption className={readerPresentation && !showCaption ? "document-callout-screen-reader" : "document-highlight-labels"}>
          {readerPresentation ? <>
            {annotations.some(mark => mark.type === "blur") && <DocumentBlurWarning />}
            <DocumentNoteList annotations={annotations} crop={crop ?? undefined} contentLanguage={contentLanguage}
              positions={layout.positions} image={dimensions ?? undefined} />
          </> : <DocumentAnnotationLabels annotations={annotations} contentLanguage={contentLanguage} />}
        </figcaption>
      )}
    </figure>
  );
}
