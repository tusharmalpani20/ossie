import type { DocumentCrop } from "@ossie/shared";
import "./document-redaction.css";
/** Confirmation preview only: the server removes these pixels from every decoded frame. */
import { cropProjection } from "./document-crop";
import { redactionPixelRegion } from "./redaction-preview-geometry";
export function RedactionPreview({
  src,
  altText,
  region,
  source,
  crop,
  onError,
}: {
  src: string;
  altText: string;
  region: DocumentCrop | null;
  source: { width: number; height: number };
  crop?: DocumentCrop;
  onError?: () => void;
}) {
  const projection = crop ? cropProjection(source, crop) : null;
  const pixels = region ? redactionPixelRegion(region, source) : null;
  const image = (
    <div
      className="redaction-preview"
      style={{
        aspectRatio: source.width / source.height,
        ...(projection
          ? {
              position: "absolute" as const,
              width: projection.width,
              height: projection.height,
              left: projection.left,
              top: projection.top,
            }
          : {}),
      }}
    >
      <img src={src} alt={altText} onError={onError} />
      {pixels && (
        <div
          className="redaction-opaque-region"
          aria-hidden="true"
          style={{
            backgroundColor: "black",
            opacity: 1,
            left: `${pixels.x * 100}%`,
            top: `${pixels.y * 100}%`,
            width: `${pixels.width * 100}%`,
            height: `${pixels.height * 100}%`,
          }}
        />
      )}
    </div>
  );
  if (crop && !projection)
    return (
      <p>This crop is too small to display. The saved crop will be retained.</p>
    );
  return crop ? (
    <div
      className="redaction-cropped-preview"
      style={{ aspectRatio: projection!.aspectRatio }}
    >
      {image}
    </div>
  ) : (
    image
  );
}
