import { useEffect, useRef, type PointerEvent } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import "../../styles/crop-stage.css";
import { drawnCrop } from "../../lib/crop-geometry";
import { AnnotationOverlay } from "./annotation-overlay";
import { adjustRectangle, sourcePoint, annotationImageMatchesSource } from "../../lib/annotation-geometry";
export function CropStage({
  src,
  altText,
  annotations,
  crop,
  source,
  previewDimensions,
  disabled,
  onBegin,
  onChange,
  onCommit,
  onCancel,
  onFailed,
  onLoaded,
  regionName = "crop",
}: {
  regionName?: string;
  onLoaded?: () => void;
  src: string;
  altText: string;
  annotations: readonly DocumentAnnotation[];
  crop: DocumentCrop | null;
  source: { width: number; height: number };
  /** Trusted thumbnail dimensions change resolution, never source coordinates. */
  previewDimensions?: { width: number; height: number };
  disabled: boolean;
  onBegin: () => void;
  onChange: (crop: DocumentCrop | null) => void;
  onCommit: () => void;
  onCancel: () => void;
  onFailed: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointer: number;
    start: { x: number; y: number };
    crop: DocumentCrop | null;
    kind: "draw" | "move" | "resize";
  } | null>(null);
  const callbacks = useRef({ onCancel });
  callbacks.current = { onCancel };
  function cancel() {
    const old = gesture.current;
    gesture.current = null;
    if (old) {
      callbacks.current.onCancel();
      if (stage.current?.hasPointerCapture(old.pointer))
        stage.current.releasePointerCapture(old.pointer);
    }
  }
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);
  useEffect(() => () => cancel(), []);
  function point(event: PointerEvent) {
    return sourcePoint(
      { x: event.clientX, y: event.clientY },
      stage.current!.getBoundingClientRect(),
    );
  }
  function start(event: PointerEvent, kind: "draw" | "move" | "resize") {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onBegin();
    gesture.current = {
      pointer: event.pointerId,
      start: point(event),
      crop,
      kind,
    };
    stage.current!.setPointerCapture(event.pointerId);
    stage.current!.focus({ preventScroll: true });
  }
  function key(event: React.KeyboardEvent) {
    if (disabled || !crop) return;
    const delta =
      event.key === "ArrowLeft"
        ? [-1, 0]
        : event.key === "ArrowRight"
          ? [1, 0]
          : event.key === "ArrowUp"
            ? [0, -1]
            : event.key === "ArrowDown"
              ? [0, 1]
              : null;
    if (!delta) return;
    event.preventDefault();
    const scale = event.shiftKey ? 10 : 1;
    onBegin();
    onChange(
      adjustRectangle(
        crop,
        (delta[0]! * scale) / source.width,
        (delta[1]! * scale) / source.height,
        event.altKey,
        { width: 1 / source.width, height: 1 / source.height },
      ),
    );
    onCommit();
  }
  return (
    <div
      ref={stage}
      className="crop-stage"
      role="group"
      aria-label={`Source screenshot ${regionName}. Arrow keys move; Alt and arrows resize.`}
      tabIndex={0}
      style={{ aspectRatio: source.width / source.height }}
      onKeyDown={key}
      onPointerDown={(event) => start(event, "draw")}
      onPointerMove={(event) => {
        const old = gesture.current;
        if (!old || disabled) return;
        const next = point(event);
        onChange(
          old.kind === "draw"
            ? drawnCrop(old.start, next, old.crop)
            : adjustRectangle(
                old.crop!,
                next.x - old.start.x,
                next.y - old.start.y,
                old.kind === "resize",
                { width: 1 / source.width, height: 1 / source.height },
              ),
        );
      }}
      onPointerUp={(event) => {
        if (!gesture.current) return;
        gesture.current = null;
        if (stage.current?.hasPointerCapture(event.pointerId))
          stage.current.releasePointerCapture(event.pointerId);
        onCommit();
      }}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
    >
      <img
        src={src}
        alt={altText}
        draggable={false}
        onError={onFailed}
        onLoad={(event) => {
          if (
            !annotationImageMatchesSource(source, {
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            }, previewDimensions)
          )
            onFailed();
          else onLoaded?.();
        }}
      />
      <AnnotationOverlay
        annotations={annotations}
        src={src}
        onImageError={onFailed}
      />
      {crop && (
        <div
          className="crop-selection"
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.width * 100}%`,
            height: `${crop.height * 100}%`,
          }}
          onPointerDown={(event) => start(event, "move")}
        >
          <button
            type="button"
            className="crop-resize"
            aria-label={`Resize ${regionName}. Alt and arrow keys adjust width and height.`}
            disabled={disabled}
            onPointerDown={(event) => start(event, "resize")}
          />
        </div>
      )}
    </div>
  );
}
