import { Button } from "@ossie/ui/components/button";
import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { AnnotationHistory } from "./annotation-history";
import { adjustRectangle } from "./annotation-geometry";
import { CropStage } from "./CropStage";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { cropProjection } from "./document-crop";
import "./document-crop.css";
export function DocumentCropDialog({
  crop,
  src,
  altText,
  decorative,
  annotations,
  source,
  disabled,
  onFailed,
  onClose,
  onApply,
}: {
  crop?: DocumentCrop;
  src: string;
  altText: string;
  decorative: boolean;
  annotations: readonly DocumentAnnotation[];
  source: { width: number; height: number };
  disabled: boolean;
  onFailed: () => void;
  onClose: () => void;
  onApply: (crop: DocumentCrop | null) => void;
}) {
  const [history] = useState(
    () => new AnnotationHistory<DocumentCrop | null>(crop ?? null),
  );
  const [, render] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const value = history.value;
  const changed = JSON.stringify(value) !== JSON.stringify(crop ?? null);
  const paint = () => render((count) => count + 1);
  function change(value: DocumentCrop | null) {
    if (disabled) return;
    history.change(value);
    paint();
  }
  function action(value: DocumentCrop | null) {
    history.change(value);
    history.commit();
    paint();
  }
  function adjust(dx: number, dy: number, resize = false) {
    if (disabled || !value) return;
    action(
      adjustRectangle(value, dx / source.width, dy / source.height, resize, {
        width: 1 / source.width,
        height: 1 / source.height,
      }),
    );
  }
  function historyKey(event: React.KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      event.stopPropagation();
      if (!disabled) {
        history[event.shiftKey ? "redo" : "undo"]();
        paint();
      }
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="document-crop-dialog"
        initialFocus={heading}
        onKeyDown={historyKey}
      >
        <DialogTitle ref={heading} tabIndex={-1}>
          Preview this crop
        </DialogTitle>
        <DialogDescription>
          Only this Step's visible area changes. Original pixels and mark
          positions remain; out-of-view marks are hidden, not deleted. Review
          the screenshot description for the cropped view.
        </DialogDescription>
        <div className="crop-comparison">
          <section>
            <h3>Source screenshot</h3>
            <CropStage
              src={src}
              altText={decorative ? "" : altText}
              annotations={annotations}
              crop={value}
              source={source}
              disabled={disabled}
              onBegin={() => history.begin()}
              onChange={change}
              onCommit={() => {
                history.commit();
                paint();
              }}
              onCancel={() => {
                history.cancel();
                paint();
              }}
              onFailed={onFailed}
            />
          </section>
          <section>
            <h3>Step view after crop</h3>
            <div
              className="crop-result-slot"
              style={{ aspectRatio: source.width / source.height }}
            >
              <div
                className="crop-result-fit"
                style={{
                  width:
                    value && cropProjection(source, value)
                      ? `${Math.min(1, value.width / value.height) * 100}%`
                      : "100%",
                }}
              >
                <DocumentAnnotatedImage
                  className="crop-result-image"
                  src={src}
                  altText={altText}
                  decorative={decorative}
                  annotations={annotations}
                  crop={value}
                  onError={onFailed}
                />
              </div>
            </div>
            <p>{value ? "Cropped screenshot" : "Full screenshot"}</p>
          </section>
        </div>
        <p>
          Draw a crop on the source, move its area, or use the resize handle.
          Arrow keys move one source pixel; Shift moves ten; Alt and arrows
          resize.
        </p>
        <div className="crop-controls">
          <Button
            variant="neutral"
            disabled={disabled}
            onClick={() => action({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 })}
          >
            Choose central crop
          </Button>
          <Button
            variant="neutral"
            disabled={disabled || !value}
            onClick={() => action(null)}
          >
            Remove crop
          </Button>
          <Button
            variant="neutral"
            disabled={disabled || !history.undoCount}
            onClick={() => {
              history.undo();
              paint();
            }}
          >
            Undo ({history.undoCount})
          </Button>
          <Button
            variant="neutral"
            disabled={disabled || !history.redoCount}
            onClick={() => {
              history.redo();
              paint();
            }}
          >
            Redo ({history.redoCount})
          </Button>
        </div>
        <div className="crop-controls" role="group" aria-label="Adjust crop">
          {[
            { label: "Move left", dx: -1, dy: 0 },
            { label: "Move right", dx: 1, dy: 0 },
            { label: "Move up", dx: 0, dy: -1 },
            { label: "Move down", dx: 0, dy: 1 },
            { label: "Narrower", dx: -1, dy: 0, resize: true },
            { label: "Wider", dx: 1, dy: 0, resize: true },
            { label: "Shorter", dx: 0, dy: -1, resize: true },
            { label: "Taller", dx: 0, dy: 1, resize: true },
          ].map((action) => (
            <Button
              key={action.label}
              variant="neutral"
              disabled={disabled || !value}
              onClick={() => adjust(action.dx, action.dy, action.resize)}
            >
              {action.label}
            </Button>
          ))}
        </div>
        <div className="crop-dialog-actions">
          <Button variant="neutral" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              disabled ||
              !changed ||
              (!!value && !cropProjection(source, value))
            }
            onClick={() => onApply(structuredClone(value))}
          >
            {value ? "Apply crop" : "Apply full screenshot"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
