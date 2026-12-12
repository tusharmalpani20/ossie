import "../../styles/annotation-overlay.css";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { DocumentAnnotation, DocumentArrow, DocumentCrop } from "@ossie/shared";
import { annotationIntersectsCrop, displayedArrow } from "../../lib/annotation-geometry";
export function annotationKind(type: DocumentAnnotation["type"]) {
  return type === "arrow"
    ? "Arrow"
    : type === "box"
      ? "Box"
      : type === "blur"
        ? "Blur"
        : "Highlight";
}
/** Shared display layer; measurement never changes the persisted normalized geometry. */
export function AnnotationOverlay({
  annotations,
  src,
  onImageError,
  onArrowPointerDown,
  onSelect,
  preview,
  review,
  crop,
}: {
  annotations: readonly DocumentAnnotation[];
  src: string;
  onImageError?: () => void;
  onSelect?: (id: string) => void;
  preview?: { id: string; show: (id: string) => void; hover: (id: string | null) => void };
  review?: { active: string | null; hover: (id: string | null) => void; toggle: (id: string) => void };
  crop?: DocumentCrop | null;
  onArrowPointerDown?: (
    mark: DocumentArrow,
    event: React.PointerEvent<SVGLineElement>,
  ) => void;
}) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, ""),
    filterId = `annotation-${instanceId}-blur`;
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
  function selection(mark: DocumentAnnotation, index: number) {
    // Reader captions and numbered buttons provide the keyboard targets.
    // The shape itself stays out of the tab order and never opens the editor.
    if (review && annotationIntersectsCrop(mark, crop ?? undefined)) return {
      "data-review-mark": true,
      "data-active": review.active === mark.id,
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType !== "touch") review.hover(mark.id);
      },
      onPointerLeave: () => review.hover(null),
      onClick: () => review.toggle(mark.id),
    };
    if (!onSelect || !annotationIntersectsCrop(mark, crop ?? undefined)) return {};
    return {
      "data-selectable-annotation": true,
      "data-annotation-id": mark.id,
      "data-previewed": preview ? preview.id === mark.id : undefined,
      onPointerEnter: preview ? () => preview.hover(mark.id) : undefined,
      onPointerLeave: preview ? () => preview.hover(null) : undefined,
      onFocus: preview ? () => preview.show(mark.id) : undefined,
      tabIndex: 0,
      role: "button" as const,
      "aria-label": `Edit ${annotationKind(mark.type)} ${index + 1}: ${mark.label}`,
      onClick: () => onSelect(mark.id),
      onKeyDown: (event: React.KeyboardEvent<SVGElement>) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSelect(mark.id);
      },
    };
  }
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${viewport.width} ${viewport.height}`}
      preserveAspectRatio="none"
      aria-hidden={onSelect ? undefined : true}
    >
      {annotations.some((mark) => mark.type === "blur") && (
        <defs>
          <filter
            id={filterId}
            filterUnits="userSpaceOnUse"
            x={-viewport.width * 0.024}
            y={-viewport.width * 0.024}
            width={viewport.width * 1.048}
            height={viewport.height + viewport.width * 0.048}
          >
            <feGaussianBlur
              stdDeviation={`${viewport.width * 0.008} ${viewport.width * 0.008}`}
              edgeMode="duplicate"
            />
          </filter>
          {annotations
            .filter((mark) => mark.type === "blur")
            .map((mark) => (
              <clipPath
                key={mark.id}
                id={`annotation-${instanceId}-${mark.id}`}
                clipPathUnits="userSpaceOnUse"
              >
                <rect
                  x={mark.x * viewport.width}
                  y={mark.y * viewport.height}
                  width={mark.width * viewport.width}
                  height={mark.height * viewport.height}
                />
              </clipPath>
            ))}
        </defs>
      )}
      {annotations.map((mark, index) => {
        // Clip the filtered duplicate, not the filter input, so neighboring pixels contribute.
        if (mark.type === "blur")
          return (
            <g
              key={mark.id}
              {...selection(mark, index)}
              className="document-blur"
              clipPath={`url(#annotation-${instanceId}-${mark.id})`}
            >
              <image
                href={src}
                x={0}
                y={0}
                width={viewport.width}
                height={viewport.height}
                preserveAspectRatio="none"
                filter={`url(#${filterId})`}
                onError={onImageError}
              />
              {review?.active === mark.id && <rect className="document-review-blur-outline"
                x={mark.x * viewport.width} y={mark.y * viewport.height}
                width={mark.width * viewport.width} height={mark.height * viewport.height} />}
            </g>
          );
        if (mark.type !== "arrow")
          return (
            <rect
              key={mark.id}
              {...selection(mark, index)}
              x={mark.x * viewport.width}
              y={mark.y * viewport.height}
              width={mark.width * viewport.width}
              height={mark.height * viewport.height}
              data-annotation-color={mark.color}
              className={
                mark.type === "box" ? "document-box" : "document-highlight"
              }
            />
          );
        const points = displayedArrow(mark, viewport);
        return (
          <g key={mark.id} data-annotation-color={mark.color} {...selection(mark, index)}>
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
            {(onArrowPointerDown || onSelect || review) && (
              <line
                className="annotation-arrow-pointer"
                x1={points.start.x}
                y1={points.start.y}
                x2={points.end.x}
                y2={points.end.y}
                onPointerDown={onArrowPointerDown ? event => onArrowPointerDown(mark, event) : undefined}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
