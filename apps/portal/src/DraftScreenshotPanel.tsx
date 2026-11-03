import type { RefObject } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { DocumentBlockActionIcon } from "./DocumentBlockActions";
import { DocumentInsertionIcon } from "./DocumentInsertionMenu";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import type { Group } from "./draft-editor-fields";
import "./screenshot-removal.css";

/** Existing-Step image inspection and actions, separate from prose/label editing. */
export function DraftScreenshotPanel({
  group,
  projectId,
  document,
  disabled,
  imageFailed,
  imageRetry,
  onImageError,
  onRetryImage,
  onAnnotate,
  onReplace,
  onRemove,
  onAttach,
  onCapture, captureDisabled, captureTrigger,
  annotationTrigger,
  replacementTrigger,
  removalTrigger,
  attachmentTrigger,
  heading,
  compact = false,
}: {
  compact?: boolean;
  group: Group;
  projectId: string;
  document: boolean;
  disabled: boolean;
  imageFailed: boolean;
  imageRetry: number;
  onImageError: () => void;
  onRetryImage: () => void;
  onAnnotate: () => void;
  onReplace: () => void;
  onRemove: () => void;
  onAttach: () => void;
  onCapture: () => void; captureDisabled: boolean; captureTrigger: RefObject<HTMLButtonElement | null>;
  annotationTrigger: RefObject<HTMLButtonElement | null>;
  replacementTrigger: RefObject<HTMLButtonElement | null>;
  removalTrigger: RefObject<HTMLButtonElement | null>;
  attachmentTrigger: RefObject<HTMLButtonElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  if (group.assetId === undefined) return null;
  if (compact && !group.assetId) return <section className="draft-screenshot-panel draft-screenshot-compact">
    <h3 ref={heading} tabIndex={-1} className="sr-only">Screenshot</h3>
    <div className="draft-screenshot-actions">
      <IconButton ref={attachmentTrigger} variant="neutral" label="Add screenshot" disabled={disabled} onClick={onAttach}><DocumentBlockActionIcon kind="image" /></IconButton>
      <IconButton ref={captureTrigger} variant="neutral" label="Capture screenshot" disabled={captureDisabled} onClick={onCapture}><DocumentInsertionIcon kind="capture" /></IconButton>
    </div>
  </section>;
  return (
    <section className="draft-screenshot-panel">
      <h3 ref={heading} tabIndex={-1}>
        {group.assetId ? "Screenshot" : "This Step has no screenshot"}
      </h3>
      {group.assetId ? (
        <>
          {!imageFailed ? (
            <DocumentAnnotatedImage
              className="content-image"
              altText={group.altText || ""}
              decorative={group.decorative}
              annotations={group.annotations ?? []}
              crop={group.crop}
              src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(group.assetId)}/original?v=${imageRetry}`}
              onError={onImageError}
            />
          ) : (
            <div className="content-image-error">
              <p role="alert">This screenshot could not load.</p>
              <Button variant="neutral" onClick={onRetryImage}>
                Retry screenshot
              </Button>
            </div>
          )}
          {document && (
            <div className="draft-screenshot-actions">
              <Button
                ref={annotationTrigger}
                variant="neutral"
                disabled={disabled || imageFailed}
                onClick={onAnnotate}
              >
                Annotate image
              </Button>
              <Button
                ref={replacementTrigger}
                variant="neutral"
                disabled={disabled}
                onClick={onReplace}
              >
                Replace screenshot
              </Button>
              <Button
                ref={removalTrigger}
                variant="danger"
                disabled={disabled}
                onClick={onRemove}
              >
                Remove screenshot
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="draft-screenshot-empty">
          <EmptyStateIllustration kind="media" />
          <p>Keep editing this Step’s instruction.</p>
          {document && (
            <div className="draft-screenshot-actions"><Button ref={captureTrigger} disabled={captureDisabled} onClick={onCapture}>Capture</Button>
            <Button ref={attachmentTrigger} disabled={disabled} onClick={onAttach}>Select from Library</Button></div>
          )}
        </div>
      )}
    </section>
  );
}
