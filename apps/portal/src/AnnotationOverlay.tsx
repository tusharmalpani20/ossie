import "./document-annotated-image.css";
import { useLayoutEffect, useRef, useState } from "react";
import type { DocumentAnnotation, DocumentArrow } from "@ossie/shared";
import { displayedArrow } from "./annotation-geometry";
export function annotationKind(type: DocumentAnnotation["type"]) {
  return type === "arrow" ? "Arrow" : type === "box" ? "Box" : "Highlight";
}
/** Shared display layer; measurement never changes the persisted normalized geometry. */
export function AnnotationOverlay({
  annotations,
  onArrowPointerDown,
}: {
  annotations: readonly DocumentAnnotation[];
  onArrowPointerDown?: (
    mark: DocumentArrow,
    event: React.PointerEvent<SVGLineElement>,
  ) => void;
}) {
  const ref = useRef<SVGSVGElement>(null),
    [viewport, setViewport] = useState({ width: 1, height: 1 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0)
        setViewport((old) =>
          old.width === rect.width && old.height === rect.height
            ? old
            : { width: rect.width, height: rect.height },
        );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${viewport.width} ${viewport.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {annotations.map((mark) => {
        if (mark.type !== "arrow")
          return (
            <rect
              key={mark.id}
              x={mark.x * viewport.width}
              y={mark.y * viewport.height}
              width={mark.width * viewport.width}
              height={mark.height * viewport.height}
              className={
                mark.type === "box" ? "document-box" : "document-highlight"
              }
            />
          );
        const points = displayedArrow(mark, viewport);
        return (
          <g key={mark.id}>
            <line
              className="document-arrow-line"
              x1={points.start.x}
              y1={points.start.y}
              x2={points.end.x}
              y2={points.end.y}
            />
            <polygon
              className="document-arrow-head"
              points={points.head
                .map((point) => `${point.x},${point.y}`)
                .join(" ")}
            />
            {onArrowPointerDown && (
              <line
                className="annotation-arrow-pointer"
                x1={points.start.x}
                y1={points.start.y}
                x2={points.end.x}
                y2={points.end.y}
                onPointerDown={(event) => onArrowPointerDown(mark, event)}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
