import { AnnotationOverlay } from "./AnnotationOverlay";
import { DocumentAnnotationLabels, DocumentBlurWarning } from "./DocumentAnnotationLabels";
import { useRef, useState, type SyntheticEvent } from "react";
import { DocumentImageCallouts, DocumentUnplacedCallouts, useDocumentImageCallouts } from "./DocumentImageCallouts";
import { cropProjection } from "./document-crop";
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
  const imageStage = useRef<HTMLDivElement>(null), labels = useRef<HTMLDivElement>(null);
  const positions = useDocumentImageCallouts(imageStage, labels, annotations, crop ?? undefined,
    readerPresentation && !!dimensions && (!crop || !!projection));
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
      style={readerPresentation && dimensions && (!crop || projection)
        ? { maxInlineSize: dimensions.width * (crop?.width ?? 1) } : undefined}>
      <div ref={imageStage} className="document-annotated-stage">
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
        {readerPresentation && !!annotations.length && <>
          <div ref={labels} className="document-callout-measurer" aria-hidden="true">
            {annotations.map(mark => <span key={mark.id} className="document-callout-label" lang={contentLanguage}>{mark.label}</span>)}
          </div>
          <DocumentImageCallouts annotations={annotations} positions={positions} contentLanguage={contentLanguage} />
        </>}
      </div>
      {readerPresentation && !!annotations.length && !!dimensions && (
        <DocumentUnplacedCallouts annotations={annotations} positions={positions} contentLanguage={contentLanguage} />
      )}
      {crop && !dimensions && <p role="status">Loading cropped screenshot…</p>}
      {crop && dimensions && !projection && (
        <p role="status">
          This crop is too small to display. Enlarge it to preview.
        </p>
      )}
      {!!annotations.length && (
        <figcaption className={readerPresentation && !annotations.some(mark => mark.type === "blur")
          ? "sr-only" : "document-highlight-labels"}>
          {readerPresentation && annotations.some(mark => mark.type === "blur") && <DocumentBlurWarning />}
          <div className={readerPresentation ? "sr-only" : undefined}>
            <DocumentAnnotationLabels annotations={annotations} contentLanguage={contentLanguage} showBlurWarning={!readerPresentation} />
          </div>
        </figcaption>
      )}
    </figure>
  );
}
