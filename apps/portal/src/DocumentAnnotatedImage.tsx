import type { SyntheticEvent } from "react";
import type { DocumentStep } from "@ossie/shared";
import "./document-annotated-image.css";
type Highlight = DocumentStep["annotations"][number];
export function DocumentAnnotatedImage({
  src,
  altText,
  decorative = false,
  annotations,
  className,
  onLoad,
  onError,
}: {
  src: string;
  altText: string;
  decorative?: boolean;
  annotations: readonly Highlight[];
  className?: string;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: (event: SyntheticEvent<HTMLImageElement>) => void;
}) {
  return (
    <figure className={`document-annotated-image ${className ?? ""}`}>
      <div className="document-annotated-source">
        <img
          src={src}
          alt={decorative ? "" : altText}
          onLoad={onLoad}
          onError={onError}
        />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          {annotations.map((mark) => (
            <rect
              key={mark.id}
              x={mark.x}
              y={mark.y}
              width={mark.width}
              height={mark.height}
              className="document-highlight"
            />
          ))}
        </svg>
      </div>
      {!!annotations.length && (
        <figcaption className="document-highlight-labels">
          <strong>Highlights:</strong>
          <ol>
            {annotations.map((mark) => (
              <li key={mark.id}>{mark.label}</li>
            ))}
          </ol>
        </figcaption>
      )}
    </figure>
  );
}
