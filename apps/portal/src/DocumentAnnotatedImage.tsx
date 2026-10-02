import { AnnotationOverlay, annotationKind } from "./AnnotationOverlay";
import { useState, type SyntheticEvent } from "react";
import { cropProjection } from "./document-crop";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import "./document-annotated-image.css";
export function DocumentAnnotatedImage({
  src,
  crop,
  altText,
  decorative = false,
  annotations,
  className,
  onLoad,
  onError,
}: {
  src: string;
  crop?: DocumentCrop | null;
  altText: string;
  decorative?: boolean;
  annotations: readonly DocumentAnnotation[];
  className?: string;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: () => void;
}) {
  const [loaded, setLoaded] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const dimensions = loaded?.src === src ? loaded : null;
  const projection =
    crop && dimensions ? cropProjection(dimensions, crop) : null;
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
      />
    </div>
  );
  return (
    <figure className={`document-annotated-image ${className ?? ""}`}>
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
      ) : (
        source
      )}
      {crop && !dimensions && <p role="status">Loading cropped screenshot…</p>}
      {crop && dimensions && !projection && (
        <p role="status">
          This crop is too small to display. Enlarge it to preview.
        </p>
      )}
      {!!annotations.length && (
        <figcaption className="document-highlight-labels">
          <strong>Annotations:</strong>
          {annotations.some((mark) => mark.type === "blur") && (
            <p>
              Blur changes appearance only. The original screenshot still
              contains these pixels.
            </p>
          )}
          <ol>
            {annotations.map((mark, index) => (
              <li key={mark.id}>
                {annotationKind(mark.type)} {index + 1}: {mark.label}
              </li>
            ))}
          </ol>
        </figcaption>
      )}
    </figure>
  );
}
