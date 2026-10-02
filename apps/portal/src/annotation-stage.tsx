import { useEffect, useRef, useState } from "react";
import type { DocumentStep } from "@ossie/shared";
import { createId } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  adjustRectangle,
  drawnRectangle,
  sourcePoint,
  type Point,
  type Rectangle,
} from "./annotation-geometry";
type Highlight = DocumentStep["annotations"][number];
type Gesture = {
  kind: "draw" | "move" | "resize";
  id: string;
  start: Point;
  rectangle: Rectangle | null;
  pointerId: number;
};
export function AnnotationStage({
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
  onLoaded,
  onFailed,
}: {
  stageRef?: React.RefObject<HTMLDivElement | null>;
  src: string;
  altText: string;
  annotations: readonly Highlight[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (marks: Highlight[]) => void;
  onBegin: () => void;
  onCommit: () => void;
  onCancel: () => void;
  disabled: boolean;
  source: { width: number; height: number };
  onLoaded: () => void;
  onFailed: () => void;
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
    rectangle: Rectangle | null = null,
  ) {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onBegin();
    onSelect(id);
    gesture.current = {
      kind,
      id,
      start: point(event),
      rectangle,
      pointerId: event.pointerId,
    };
    stage.current?.focus({ preventScroll: true });
    stage.current?.setPointerCapture(event.pointerId);
  }
  function move(event: React.PointerEvent) {
    const current = gesture.current;
    if (!current || live.current.disabled) return;
    const end = point(event);
    let rectangle: Rectangle | null;
    if (current.kind === "draw") rectangle = drawnRectangle(current.start, end);
    else
      rectangle = adjustRectangle(
        current.rectangle!,
        end.x - current.start.x,
        end.y - current.start.y,
        current.kind === "resize",
        { width: 1 / source.width, height: 1 / source.height },
      );
    if (!rectangle) return;
    const marks = [...live.current.annotations],
      index = marks.findIndex((mark) => mark.id === current.id);
    const mark = {
      ...(index >= 0
        ? marks[index]
        : { id: current.id, type: "highlight" as const, label: "" }),
      ...rectangle,
    } as Highlight;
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
    resize = event.altKey,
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
          ? {
              ...value,
              ...adjustRectangle(mark, dx, dy, resize, {
                width: 1 / source.width,
                height: 1 / source.height,
              }),
            }
          : value,
      ),
    );
    onCommit();
  }
  return (
    <div className="annotation-stage-area">
      <div className="annotation-stage-tools">
        <Button
          variant={drawing ? "default" : "neutral"}
          aria-pressed={drawing}
          disabled={disabled}
          onClick={() => setDrawing(!drawing)}
        >
          Highlight
        </Button>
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
      <div className="annotation-stage-scroll">
        <div
          ref={stage}
          role="group"
          className={`annotation-stage ${drawing ? "annotation-stage-drawing" : ""}`}
          tabIndex={0}
          aria-label={
            selected
              ? `Screenshot stage, selected Highlight: ${annotations.find((mark) => mark.id === selected)?.label || "Add a label"}`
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
                event.currentTarget.naturalWidth === source.width &&
                event.currentTarget.naturalHeight === source.height
              )
                onLoaded();
              else onFailed();
            }}
            onError={onFailed}
          />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {annotations.map((mark) => (
              <rect
                key={mark.id}
                {...{
                  x: mark.x,
                  y: mark.y,
                  width: mark.width,
                  height: mark.height,
                }}
                className="document-highlight"
              />
            ))}
          </svg>
          {annotations.map((mark, index) => (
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
                aria-label={`Highlight ${index + 1}: ${mark.label || "Add an accessible label"}`}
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
                  aria-label={`Resize Highlight ${index + 1}. Alt and arrow keys resize.`}
                  disabled={disabled}
                  onPointerDown={(event) =>
                    start(event, "resize", mark.id, mark)
                  }
                  onKeyDown={(event) => nudge(mark.id, event, true)}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <p className="content-meta">
        Draw a Highlight, or select one to move it. Arrow keys move one image
        pixel; Shift moves ten. Alt and arrows resize.
      </p>
    </div>
  );
}
