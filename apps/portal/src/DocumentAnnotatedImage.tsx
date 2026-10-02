import type { SyntheticEvent } from "react";
import type { DocumentAnnotation } from "@ossie/shared";
import "./document-annotated-image.css";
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
  annotations: readonly DocumentAnnotation[];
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
              className={
                mark.type === "box" ? "document-box" : "document-highlight"
              }
            />
          ))}
        </svg>
      </div>
      {!!annotations.length && (
        <figcaption className="document-highlight-labels">
          <strong>Annotations:</strong>
          <ol>
            {annotations.map((mark, index) => (
              <li key={mark.id}>
                {mark.type === "box" ? "Box" : "Highlight"} {index + 1}:{" "}
                {mark.label}
              </li>
            ))}
          </ol>
        </figcaption>
      )}
    </figure>
  );
}
