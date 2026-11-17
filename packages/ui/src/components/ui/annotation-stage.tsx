import "../../styles/annotation-stage.css";
import { AnnotationOverlay, annotationKind } from "./annotation-overlay";
import { useEffect, useRef, useState } from "react";
import type { DocumentAnnotation } from "@ossie/shared";
import { createId } from "@ossie/shared";
import { Button } from "./button";
import { IconButton } from "./icon-button";
import { Highlighter, ArrowUpRight, Square, Blend, ZoomIn, ZoomOut, Scan } from "lucide-react";
import {
  adjustRectangle,
  adjustArrow,
  adjustAnnotation,
  annotationImageMatchesSource,
  type AnnotationImageDimensions,
  drawnArrow,
  type MarkAdjustment,
  drawnRectangle,
  sourcePoint,
  type Point,
} from "../../lib/annotation-geometry";

type Gesture = {
  kind: "draw" | "move" | "resize" | "start" | "end";
  type: DocumentAnnotation["type"];
  id: string;
  start: Point;
  mark: DocumentAnnotation | null;
  pointerId: number;
};
export function AnnotationStage({
  tool,
  onTool,
  stageRef,
  src,
  altText,
  annotations,
  selected,
  onSelect,
  onChange,
  onBegin,
  onCommit,
  onCancel,
  disabled,
  source,
  previewDimensions,
  onLoaded,
  onFailed,
  compactControls = false,
}: {
  tool: DocumentAnnotation["type"];
  onTool: (tool: DocumentAnnotation["type"]) => void;
  stageRef?: React.RefObject<HTMLDivElement | null>;
  src: string;
  altText: string;
  annotations: readonly DocumentAnnotation[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (marks: DocumentAnnotation[]) => void;
  onBegin: () => void;
  onCommit: () => void;
  onCancel: () => void;
  disabled: boolean;
  source: AnnotationImageDimensions;
  previewDimensions?: AnnotationImageDimensions;
  onLoaded: () => void;
  onFailed: () => void;
  compactControls?: boolean;
}) {
  const [zoom, setZoom] = useState(1),
    [drawing, setDrawing] = useState(true);
  const ownStage = useRef<HTMLDivElement>(null),
    stage = stageRef ?? ownStage,
    gesture = useRef<Gesture | null>(null);
  const live = useRef({ annotations, disabled });
  live.current = { annotations, disabled };
  function cancelGesture() {
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    if (stage.current?.hasPointerCapture(current.pointerId))
      stage.current.releasePointerCapture(current.pointerId);
    onCancel();
  }
  useEffect(() => {
    if (disabled) cancelGesture();
  }, [disabled]);
  useEffect(() => () => cancelGesture(), []);
  function point(event: React.PointerEvent) {
    return sourcePoint(
      { x: event.clientX, y: event.clientY },
      stage.current!.getBoundingClientRect(),
    );
  }
  function start(
    event: React.PointerEvent,
    kind: Gesture["kind"],
    id = createId(),
    mark: DocumentAnnotation | null = null,
  ) {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onBegin();
    onSelect(id);
    gesture.current = {
      kind,
      type: tool,
      id,
      start: point(event),
      mark,
      pointerId: event.pointerId,
    };
    stage.current?.focus({ preventScroll: true });
    stage.current?.setPointerCapture(event.pointerId);
  }
  function move(event: React.PointerEvent) {
    const current = gesture.current;
    if (!current || live.current.disabled) return;
    const end = point(event);
    const marks = [...live.current.annotations],
      index = marks.findIndex((mark) => mark.id === current.id);
    let mark: DocumentAnnotation;
    if (current.kind === "draw") {
      const geometry =
        current.type === "arrow"
          ? drawnArrow(current.start, end)
          : drawnRectangle(current.start, end);
      if (!geometry) {
        if (index >= 0)
          onChange(marks.filter((mark) => mark.id !== current.id));
        return;
      }
      mark = {
        id: current.id,
        type: current.type,
        label: index >= 0 ? marks[index]!.label : "",
        ...geometry,
      } as DocumentAnnotation;
    } else {
      const original = current.mark!;
      const geometry =
        original.type === "arrow"
          ? adjustArrow(
              original,
              end.x - current.start.x,
              end.y - current.start.y,
              current.kind === "start"
                ? "start"
                : current.kind === "end"
                  ? "end"
                  : null,
            )
          : {
              ...original,
              ...adjustRectangle(
                original,
                end.x - current.start.x,
                end.y - current.start.y,
                current.kind === "resize",
                { width: 1 / source.width, height: 1 / source.height },
              ),
            };
      // Coincident endpoint proposals keep the preceding valid gesture state.
      if (original.type === "arrow" && geometry === original) return;
      mark = geometry;
    }
    if (index >= 0) marks[index] = mark;
    else if (marks.length < 200) marks.push(mark);
    onChange(marks);
  }
  function finish(event: React.PointerEvent, cancel = false) {
    if (!gesture.current) return;
    gesture.current = null;
    if (stage.current?.hasPointerCapture(event.pointerId))
      stage.current.releasePointerCapture(event.pointerId);
    if (cancel) onCancel();
    else onCommit();
  }
  function nudge(
    id: string,
    event: React.KeyboardEvent,
    adjustment: MarkAdjustment = event.altKey ? "end" : "move",
  ) {
    if (
      disabled ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const mark = annotations.find((value) => value.id === id);
    if (!mark) return;
    const amount = event.shiftKey ? 10 : 1,
      dx =
        (event.key === "ArrowLeft"
          ? -amount
          : event.key === "ArrowRight"
            ? amount
            : 0) / source.width,
      dy =
        (event.key === "ArrowUp"
          ? -amount
          : event.key === "ArrowDown"
            ? amount
            : 0) / source.height;
    onBegin();
    onChange(
      annotations.map((value) =>
        value.id === id
          ? adjustAnnotation(mark, dx, dy, adjustment, source)
          : value,
      ),
    );
    onCommit();
  }
  const selectedMark = annotations.find((mark) => mark.id === selected);
  return (
    <div className="annotation-stage-area" data-compact={compactControls}>
      {compactControls ? <>
      <div className="annotation-stage-tools"><div className="annotation-drawing-tools">
        {(["highlight", "arrow", "box", "blur"] as const).map(kind => {
          const Glyph = { highlight: Highlighter, arrow: ArrowUpRight, box: Square, blur: Blend }[kind];
          return <IconButton key={kind} label={annotationKind(kind)} variant={drawing && tool === kind ? "default" : "neutral"}
            aria-pressed={drawing && tool === kind} disabled={disabled} onClick={() => { onTool(kind); setDrawing(true); }}><Glyph aria-hidden="true" /></IconButton>;
        })}
      </div><div className="annotation-zoom-tools">
        <IconButton label="Zoom out" variant="neutral" disabled={disabled} onClick={() => setZoom(value => Math.max(.5, value - .25))}><ZoomOut aria-hidden="true" /></IconButton>
        <span className="annotation-stage-zoom">{Math.round(zoom * 100)}%</span>
        <IconButton label="Zoom in" variant="neutral" disabled={disabled} onClick={() => setZoom(value => Math.min(3, value + .25))}><ZoomIn aria-hidden="true" /></IconButton>
        <IconButton label="Fit image" variant="neutral" disabled={disabled} onClick={() => setZoom(1)}><Scan aria-hidden="true" /></IconButton>
      </div></div>
      </> : <>
      <div className="annotation-stage-tools">
        {(["highlight", "arrow", "box", "blur"] as const).map((kind) => (
          <Button
            key={kind}
            variant={drawing && tool === kind ? "default" : "neutral"}
            aria-pressed={drawing && tool === kind}
            disabled={disabled}
            onClick={() => {
              onTool(kind);
              setDrawing(true);
            }}
          >
            {annotationKind(kind)}
          </Button>
        ))}
        <Button
          variant="neutral"
          disabled={disabled}
          onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))}
        >
          Zoom out
        </Button>
        <span>{Math.round(zoom * 100)}%</span>
        <Button
          variant="neutral"
          disabled={disabled}
          onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
        >
          Zoom in
        </Button>
        <Button
          variant="neutral"
          disabled={disabled}
          onClick={() => setZoom(1)}
        >
          Fit image
        </Button>
      </div>
      </>}
      <div className="annotation-stage-scroll">
        <div
          ref={stage}
          role="group"
          className={`annotation-stage ${drawing ? "annotation-stage-drawing" : ""}`}
          tabIndex={0}
          aria-label={
            selectedMark
              ? `Screenshot stage, selected ${annotationKind(selectedMark.type)}: ${selectedMark.label || "Add a label"}`
              : "Screenshot annotation stage"
          }
          style={{
            width: `${zoom * 100}%`,
            aspectRatio: `${source.width}/${source.height}`,
          }}
          onPointerDown={(event) => {
            if (drawing && annotations.length < 200) start(event, "draw");
            else onSelect(null);
          }}
          onPointerMove={move}
          onPointerUp={(event) => finish(event)}
          onPointerCancel={(event) => finish(event, true)}
          onLostPointerCapture={() => cancelGesture()}
          onKeyDown={(event) => {
            if (selected) nudge(selected, event);
          }}
        >
          <img
            src={src}
            alt={altText}
            draggable={false}
            onLoad={(event) => {
              if (
                annotationImageMatchesSource(source, {
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                }, previewDimensions)
              )
                onLoaded();
              else onFailed();
            }}
            onError={onFailed}
          />
          <AnnotationOverlay
            annotations={annotations}
            src={src}
            onImageError={onFailed}
            onArrowPointerDown={(mark, event) => {
              if (disabled) return;
              setDrawing(false);
              start(event, "move", mark.id, mark);
            }}
          />

          {annotations.map((mark, index) =>
            mark.type === "arrow" ? (
              <div key={mark.id}>
                <button
                  type="button"
                  className="annotation-arrow-hit"
                  style={{
                    left: `${(mark.x + mark.endX) * 50}%`,
                    top: `${(mark.y + mark.endY) * 50}%`,
                  }}
                  aria-label={`Arrow ${index + 1}: ${mark.label || "Add an accessible label"}. Move Arrow.`}
                  disabled={disabled}
                  onFocus={() => onSelect(mark.id)}
                  onClick={() => {
                    onSelect(mark.id);
                    setDrawing(false);
                  }}
                  onPointerDown={(event) => {
                    setDrawing(false);
                    start(event, "move", mark.id, mark);
                  }}
                  onKeyDown={(event) => nudge(mark.id, event)}
                />
                {selected === mark.id &&
                  (["start", "end"] as const).map((endpoint) => (
                    <button
                      key={endpoint}
                      type="button"
                      className={`annotation-arrow-endpoint annotation-arrow-endpoint-${endpoint}`}
                      style={{
                        left: `${(endpoint === "start" ? mark.x : mark.endX) * 100}%`,
                        top: `${(endpoint === "start" ? mark.y : mark.endY) * 100}%`,
                      }}
                      aria-label={`Adjust Arrow ${index + 1} ${endpoint} point. Arrow keys adjust this endpoint.`}
                      disabled={disabled}
                      onPointerDown={(event) =>
                        start(event, endpoint, mark.id, mark)
                      }
                      onKeyDown={(event) => nudge(mark.id, event, endpoint)}
                    >
                      <span aria-hidden="true">
                        {endpoint === "start" ? "S" : "E"}
                      </span>
                    </button>
                  ))}
              </div>
            ) : (
              <div
                key={mark.id}
                className={`annotation-mark ${selected === mark.id ? "annotation-mark-selected" : ""}`}
                style={{
                  left: `${mark.x * 100}%`,
                  top: `${mark.y * 100}%`,
                  width: `${mark.width * 100}%`,
                  height: `${mark.height * 100}%`,
                }}
              >
                <button
                  type="button"
                  className="annotation-mark-hit"
                  aria-label={`${annotationKind(mark.type)} ${index + 1}: ${mark.label || "Add an accessible label"}`}
                  disabled={disabled}
                  onFocus={() => onSelect(mark.id)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(mark.id);
                    setDrawing(false);
                  }}
                  onPointerDown={(event) => {
                    setDrawing(false);
                    start(event, "move", mark.id, mark);
                  }}
                  onKeyDown={(event) => nudge(mark.id, event)}
                />
                {selected === mark.id && (
                  <button
                    type="button"
                    className="annotation-resize-handle"
                    aria-label={`Resize ${annotationKind(mark.type)} ${index + 1}. Alt and arrow keys resize.`}
                    disabled={disabled}
                    onPointerDown={(event) =>
                      start(event, "resize", mark.id, mark)
                    }
                    onKeyDown={(event) => nudge(mark.id, event, "resize")}
                  />
                )}
              </div>
            ),
          )}
        </div>
      </div>
      {compactControls ? <details className="annotation-stage-help"><summary>Drawing shortcuts</summary>
      <p className="annotation-stage-help">
        Draw a Highlight, Arrow, Box or Blur, or select a mark to move it. Arrow
        keys move one image pixel; Shift moves ten. Alt and arrows resize a
        rectangle or adjust an Arrow’s end point.
      </p>
      </details> : <>
      <p className="annotation-stage-help">
        Draw a Highlight, Arrow, Box or Blur, or select a mark to move it. Arrow
        keys move one image pixel; Shift moves ten. Alt and arrows resize a
        rectangle or adjust an Arrow’s end point.
      </p>
      </>}
    </div>
  );
}
